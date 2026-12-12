import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  type KafkaDraftReady,
  type KafkaMessageCreated,
  kafkaTopics,
} from '@support-desk/contracts';
import { PgService } from '../../../platform/db/pg.service';

export type DraftJob = {
  sourceMessageId: string;
  ticketId: string;
  leaseToken: string;
  leaseRemainingMs: number;
  attempts: number;
  payload: KafkaMessageCreated['payload'];
};

const defaultLeaseDurationMs = 30_000;
export const maxDraftJobAttempts = 3;

@Injectable()
export class DraftJobRepository {
  constructor(private readonly pg: PgService) {}

  async claim(
    leaseDurationMs = defaultLeaseDurationMs,
  ): Promise<DraftJob | null> {
    const db = await this.pg.getDataSource();
    const leaseToken = randomUUID();
    return db.transaction(async (manager) => {
      await manager.query(
        `WITH expired AS (
           SELECT source_message_id FROM ai.draft_jobs
            WHERE status = 'processing' AND attempts >= $1
              AND lease_expires_at <= clock_timestamp()
            LIMIT 50
            FOR UPDATE SKIP LOCKED
         ) UPDATE ai.draft_jobs
            SET status = 'failed',
                failure_code = 'lease_expired_max_attempts',
                lease_token = NULL,
                lease_expires_at = NULL,
                updated_at = clock_timestamp()
          WHERE source_message_id IN (SELECT source_message_id FROM expired)`,
        [maxDraftJobAttempts],
      );

      const rows = await manager.query<DraftJob[]>(
        `WITH candidate AS (
           SELECT source_message_id
             FROM ai.draft_jobs
             WHERE (status = 'pending' AND attempts < $3 AND available_at <= clock_timestamp())
               OR (status = 'processing'
                   AND attempts < $3
                   AND lease_expires_at <= clock_timestamp())
            ORDER BY available_at, created_at, source_message_id
            LIMIT 1
            FOR UPDATE SKIP LOCKED
         ), claimed AS (
           UPDATE ai.draft_jobs AS job
            SET status = 'processing',
                attempts = job.attempts + 1,
                lease_token = $1,
                lease_expires_at = clock_timestamp() + ($2 * interval '1 millisecond'),
                failure_code = NULL,
                updated_at = clock_timestamp()
           FROM candidate
          WHERE job.source_message_id = candidate.source_message_id
         RETURNING job.source_message_id AS "sourceMessageId",
                   job.ticket_id AS "ticketId",
                   job.lease_token AS "leaseToken",
                   GREATEST(0, floor(EXTRACT(EPOCH FROM (job.lease_expires_at - clock_timestamp())) * 1000))::int AS "leaseRemainingMs",
                   job.attempts,
                   job.payload
         ) SELECT * FROM claimed`,
        [
          leaseToken,
          Math.max(1, Math.trunc(leaseDurationMs)),
          maxDraftJobAttempts,
        ],
      );
      return rows[0] ?? null;
    });
  }

  async complete(
    job: DraftJob,
    draft: KafkaDraftReady['payload'],
    result: unknown,
  ): Promise<boolean> {
    const db = await this.pg.getDataSource();
    return db.transaction(async (manager) => {
      const updated = await manager.query<{ source_message_id: string }[]>(
        `WITH completed AS (UPDATE ai.draft_jobs
            SET status = 'completed',
                result = $3::jsonb,
                failure_code = NULL,
                lease_token = NULL,
                lease_expires_at = NULL,
                updated_at = clock_timestamp()
          WHERE source_message_id = $1
            AND status = 'processing'
            AND lease_token = $2
            AND lease_expires_at > clock_timestamp()
         RETURNING source_message_id) SELECT source_message_id FROM completed`,
        [
          job.sourceMessageId,
          job.leaseToken,
          result === undefined ? null : JSON.stringify(result),
        ],
      );
      if (!updated.length) return false;

      await manager.query(
        `INSERT INTO ai.drafts
           (id, source_message_id, ticket_id, text, citations, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [
          draft.id,
          job.sourceMessageId,
          job.ticketId,
          draft.text,
          JSON.stringify(draft.citations ?? []),
          draft.createdAt,
        ],
      );

      const [{ occurred_at: occurredAt }] = await manager.query<
        { occurred_at: Date | string }[]
      >('SELECT clock_timestamp() AS occurred_at');
      const eventId = randomUUID();
      const event: KafkaDraftReady = {
        eventId,
        ticketId: job.ticketId,
        version: 1,
        occurredAt: new Date(occurredAt).toISOString(),
        payload: draft,
      };
      await manager.query(
        `INSERT INTO ai.draft_outbox (event_id, topic, event_key, payload)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [eventId, kafkaTopics.draftReady, job.ticketId, JSON.stringify(event)],
      );
      return true;
    });
  }

  async fail(
    job: DraftJob,
    code: string,
    retryable: boolean,
  ): Promise<boolean> {
    const db = await this.pg.getDataSource();
    const rows = await db.query<{ source_message_id: string }[]>(
      `WITH failed AS (UPDATE ai.draft_jobs
          SET status = CASE
                WHEN $3::boolean AND attempts < $5 THEN 'pending'
                ELSE 'failed'
              END,
              available_at = CASE
                WHEN $3::boolean AND attempts < $5 THEN
                  clock_timestamp() +
                    (CASE attempts WHEN 1 THEN 1000 WHEN 2 THEN 2500 ELSE 5000 END
                     * interval '1 millisecond')
                ELSE available_at
              END,
              failure_code = $4,
              lease_token = NULL,
              lease_expires_at = NULL,
              updated_at = clock_timestamp()
        WHERE source_message_id = $1
          AND status = 'processing'
          AND lease_token = $2
          AND lease_expires_at > clock_timestamp()
       RETURNING source_message_id) SELECT source_message_id FROM failed`,
      [
        job.sourceMessageId,
        job.leaseToken,
        retryable,
        code,
        maxDraftJobAttempts,
      ],
    );
    return rows.length > 0;
  }
}
