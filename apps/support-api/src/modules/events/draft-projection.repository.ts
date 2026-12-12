import { Injectable, NotFoundException } from '@nestjs/common';
import {
  kafkaDraftReadySchema,
  kafkaTopics,
  type DraftCitation,
  type Draft,
} from '@support-desk/contracts';
import { PgService } from '../../platform/db/pg.service';

interface TicketDraftRow {
  id: string;
  ticketId: string;
  sourceMessageId: string;
  text: string;
  createdAt: Date | string;
  citations: DraftCitation[] | null;
  needsHuman: boolean | null;
}

function toDraft(row: TicketDraftRow, triggerSeq: number): Draft {
  return {
    id: row.id,
    ticketId: row.ticketId,
    sourceMessageId: row.sourceMessageId,
    text: row.text,
    createdAt: new Date(row.createdAt).toISOString(),
    triggerSeq,
    ...(row.citations ? { citations: row.citations } : {}),
    ...(row.needsHuman !== null ? { needsHuman: row.needsHuman } : {}),
  };
}

@Injectable()
export class DraftProjectionRepository {
  constructor(private readonly pg: PgService) {}

  async getDraft(ticketId: string): Promise<{ draft: Draft | null }> {
    const db = await this.pg.getDataSource();
    const tickets = await db.query<{ id: string }[]>(
      'SELECT id FROM support.tickets WHERE id = $1',
      [ticketId],
    );
    if (!tickets[0]) throw new NotFoundException();
    const rows = await db.query<Array<TicketDraftRow & { triggerSeq: number }>>(
      `SELECT d.id, d.ticket_id AS "ticketId",
              d.source_message_id AS "sourceMessageId", d.text,
              d.created_at AS "createdAt", d.citations,
              d.needs_human AS "needsHuman", m.seq AS "triggerSeq"
         FROM support.tickets t
         JOIN support.ticket_drafts d ON d.ticket_id = t.id
         JOIN support.messages m ON m.id = d.source_message_id
                              AND m.ticket_id = t.id
                              AND m.author_role = 'customer'
        WHERE t.id = $1 AND t.status <> 'closed'
          AND (t.bot_state IS NULL OR t.bot_state = 'waiting_agent')
          AND m.seq = (
            SELECT seq FROM support.messages WHERE ticket_id = t.id AND author_role IN ('customer', 'agent')
            ORDER BY seq DESC LIMIT 1
          )`,
      [ticketId],
    );
    const row = rows[0];
    return {
      draft: row ? toDraft(row, row.triggerSeq) : null,
    };
  }

  async persistDraftEvent(
    topic: string,
    partition: number,
    offset: string,
    rawPayload: string | null,
    messageKey: string | null,
  ): Promise<Draft | null> {
    let parsed: unknown;
    try {
      if (!rawPayload) throw new Error('message value is missing');
      parsed = JSON.parse(rawPayload) as unknown;
    } catch {
      await this.persistRejection(
        topic,
        partition,
        offset,
        null,
        'Invalid JSON message',
      );
      return null;
    }
    const result = kafkaDraftReadySchema.safeParse(parsed);
    if (!result.success) {
      await this.persistRejection(
        topic,
        partition,
        offset,
        null,
        `Invalid ${kafkaTopics.draftReady} event: ${result.error.issues
          .map(
            (issue) => `${issue.path.join('.') || 'message'} ${issue.message}`,
          )
          .join('; ')}`,
      );
      return null;
    }

    const event = result.data;
    if (messageKey !== event.ticketId) {
      await this.persistRejection(
        topic,
        partition,
        offset,
        null,
        'Kafka message key must equal ticketId',
      );
      return null;
    }
    const db = await this.pg.getDataSource();
    return db.transaction(async (manager) => {
      const inserted = await manager.query<{ event_id: string }[]>(
        `INSERT INTO support.kafka_inbox
           (topic, partition, "offset", event_id, rejection_reason)
         VALUES ($1, $2, $3, $4, NULL)
         ON CONFLICT DO NOTHING
         RETURNING event_id`,
        [topic, partition, offset, event.eventId],
      );
      if (!inserted.length) return null;

      const [ticket] = await manager.query<
        {
          status: string;
          bot_state: string | null;
        }[]
      >(
        'SELECT status, bot_state FROM support.tickets WHERE id = $1 FOR UPDATE',
        [event.ticketId],
      );
      if (!ticket || ticket.status === 'closed' || (ticket.bot_state && ticket.bot_state !== 'waiting_agent')) {
        return null;
      }

      const [source] = await manager.query<{ id: string; seq: number; author_role: string }[]>(
        `SELECT id, seq, author_role FROM support.messages
          WHERE ticket_id = $1 AND author_role IN ('customer', 'agent')
          ORDER BY seq DESC LIMIT 1`,
        [event.ticketId],
      );
      if (source?.author_role !== 'customer' || source.id !== event.payload.sourceMessageId) return null;

      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [event.payload.id],
      );
      const [draftIdOwner] = await manager.query<{ ticket_id: string }[]>(
        'SELECT ticket_id FROM support.ticket_drafts WHERE id = $1',
        [event.payload.id],
      );
      if (draftIdOwner && draftIdOwner.ticket_id !== event.ticketId)
        return null;

      const rows = await manager.query<TicketDraftRow[]>(
        `INSERT INTO support.ticket_drafts AS existing
           (ticket_id, id, source_message_id, text, occurred_at, created_at, citations, needs_human)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (ticket_id) DO UPDATE SET
           id = EXCLUDED.id,
           source_message_id = EXCLUDED.source_message_id,
           text = EXCLUDED.text,
           occurred_at = EXCLUDED.occurred_at,
           created_at = EXCLUDED.created_at,
           citations = EXCLUDED.citations,
           needs_human = EXCLUDED.needs_human
         WHERE existing.source_message_id <> EXCLUDED.source_message_id
            OR EXCLUDED.occurred_at > existing.occurred_at
         RETURNING id, ticket_id AS "ticketId",
                   source_message_id AS "sourceMessageId", text,
                   created_at AS "createdAt", citations, needs_human AS "needsHuman"`,
        [
          event.ticketId,
          event.payload.id,
          event.payload.sourceMessageId,
          event.payload.text,
          event.occurredAt,
          event.payload.createdAt,
          event.payload.citations ? JSON.stringify(event.payload.citations) : null,
          event.payload.needsHuman ?? null,
        ],
      );
      const row = rows[0];
      return row ? toDraft(row, source.seq) : null;
    });
  }

  private async persistRejection(
    topic: string,
    partition: number,
    offset: string,
    eventId: string | null,
    reason: string,
  ): Promise<void> {
    const db = await this.pg.getDataSource();
    await db.transaction((manager) =>
      manager.query(
        `INSERT INTO support.kafka_inbox
           (topic, partition, "offset", event_id, rejection_reason)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [topic, partition, offset, eventId, reason],
      ),
    );
  }
}
