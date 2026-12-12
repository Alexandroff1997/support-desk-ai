import {
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  kafkaDraftReadySchema,
  kafkaTopics,
  type DraftCitation,
  type Draft,
} from '@support-desk/contracts';
import { Kafka, Partitioners, type Consumer, type Producer } from 'kafkajs';
import type { AppConfig } from '../../config/env.schema';
import { PgService } from '../../platform/db/pg.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

interface OutboxRow {
  event_id: string;
  topic: string;
  event_key: string;
  payload: unknown;
}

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

const relayLockKey = '754901123';
const retryDelayMs = 500;
const idleDelayMs = 250;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function serialize(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

@Injectable()
export class EventsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly brokers: string[];
  private readonly kafka?: Kafka;
  private producer?: Producer;
  private currentConsumer?: Consumer;
  private producerReady = false;
  private stopping = false;
  private relayTask?: Promise<void>;
  private consumerTask?: Promise<void>;
  private reconnectTimer?: NodeJS.Timeout;
  private resolveReconnect?: () => void;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly pg: PgService,
    private readonly realtime: RealtimeGateway,
  ) {
    this.brokers = config.get('KAFKA_BROKERS', { infer: true });
    if (this.brokers.length) {
      this.kafka = new Kafka({
        clientId: 'support-api',
        brokers: this.brokers,
        connectionTimeout: 3000,
        requestTimeout: 5000,
        retry: { initialRetryTime: 250, retries: 2 },
      });
      this.producer = this.kafka.producer({
        allowAutoTopicCreation: false,
        createPartitioner: Partitioners.DefaultPartitioner,
      });
    }
  }

  onApplicationBootstrap(): void {
    if (!this.kafka || !this.producer) return;
    this.relayTask = this.relayLoop();
    this.consumerTask = this.consumeUntilStopped();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
      this.resolveReconnect?.();
      this.resolveReconnect = undefined;
    }
    const consumer = this.currentConsumer;
    if (consumer) {
      await consumer.stop().catch(() => undefined);
      await consumer.disconnect().catch(() => undefined);
    }
    await Promise.all([this.relayTask, this.consumerTask]);
    if (this.producer) await this.producer.disconnect().catch(() => undefined);
  }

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

  private async relayLoop(): Promise<void> {
    while (!this.stopping) {
      try {
        await this.ensureProducer();
        const didWork = await this.publishNext();
        if (!didWork) await pause(idleDelayMs);
      } catch (error) {
        this.producerReady = false;
        this.logger.warn(
          `Kafka outbox relay retry: ${this.errorMessage(error)}`,
        );
        await this.producer?.disconnect().catch(() => undefined);
        if (!this.stopping) await pause(retryDelayMs);
      }
    }
  }

  private async ensureProducer(): Promise<void> {
    if (this.producerReady || !this.producer) return;
    await this.producer.connect();
    this.producerReady = true;
  }

  private async publishNext(): Promise<boolean> {
    const db = await this.pg.getDataSource();
    return db.transaction(async (manager) => {
      const [lock] = await manager.query<{ locked: boolean }[]>(
        'SELECT pg_try_advisory_xact_lock($1::bigint) AS locked',
        [relayLockKey],
      );
      if (!lock?.locked) return false;

      const [event] = await manager.query<OutboxRow[]>(
        `SELECT event_id, topic, event_key, payload
           FROM support.outbox
          WHERE published_at IS NULL
          ORDER BY created_at, event_id
          LIMIT 1
          FOR UPDATE`,
      );
      if (!event) return false;

      await this.producer!.send({
        topic: event.topic,
        acks: -1,
        messages: [
          {
            key: event.event_key,
            value: serialize(event.payload),
            headers: { event_key: event.event_key },
          },
        ],
      });
      await manager.query(
        'UPDATE support.outbox SET published_at = clock_timestamp() WHERE event_id = $1',
        [event.event_id],
      );
      return true;
    });
  }

  private async consumeUntilStopped(): Promise<void> {
    while (!this.stopping && this.kafka) {
      const consumer = this.kafka.consumer({
        groupId: 'support-api-drafts-v1',
        sessionTimeout: 10_000,
        heartbeatInterval: 3_000,
        retry: { restartOnFailure: () => Promise.resolve(false) },
      });
      this.currentConsumer = consumer;
      try {
        await consumer.connect();
        if (this.stopping) {
          await consumer.disconnect();
          break;
        }
        await consumer.subscribe({
          topic: kafkaTopics.draftReady,
          fromBeginning: true,
        });
        if (this.stopping) break;
        const stopped = new Promise<void>((resolve) => {
          consumer.on(consumer.events.STOP, () => {
            if (this.stopping) resolve();
          });
          consumer.on(consumer.events.CRASH, () => resolve());
        });
        await consumer.run({
          autoCommit: false,
          eachMessage: async ({ topic, partition, message }) => {
            const draft = await this.persistDraftEvent(
              topic,
              partition,
              message.offset,
              message.value?.toString('utf8') ?? null,
              message.key?.toString('utf8') ?? null,
            );
            if (draft) this.realtime.publishDraft(draft);
            await consumer.commitOffsets([
              {
                topic,
                partition,
                offset: (BigInt(message.offset) + 1n).toString(),
              },
            ]);
          },
        });
        await stopped;
      } catch (error) {
        if (!this.stopping) {
          this.logger.warn(
            `Kafka draft consumer retry: ${this.errorMessage(error)}`,
          );
        }
      }

      if (!this.stopping) {
        await consumer.stop().catch(() => undefined);
        await consumer.disconnect().catch(() => undefined);
        await this.waitBeforeReconnect();
      }
    }
    this.currentConsumer = undefined;
  }

  private async persistDraftEvent(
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

  private waitBeforeReconnect(): Promise<void> {
    return new Promise((resolve) => {
      this.resolveReconnect = resolve;
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = undefined;
        this.resolveReconnect = undefined;
        resolve();
      }, retryDelayMs);
    });
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
