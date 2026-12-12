import { Injectable } from '@nestjs/common';
import {
  kafkaMessageCreatedSchema,
  kafkaTopics,
} from '@support-desk/contracts';
import { PgService } from '../../../platform/db/pg.service';

@Injectable()
export class MessageCreatedProcessor {
  constructor(private readonly pgService: PgService) {}

  async process(
    topic: string,
    partition: number,
    offset: string,
    key: Buffer | null,
    value: Buffer | null,
  ): Promise<void> {
    let parsed: unknown;
    try {
      if (!value) {
        throw new Error('message value is missing');
      }
      parsed = JSON.parse(value.toString('utf8')) as unknown;
    } catch {
      await this.reject(topic, partition, offset, null, 'Invalid JSON message');
      return;
    }

    const result = kafkaMessageCreatedSchema.safeParse(parsed);
    if (!result.success) {
      await this.reject(
        topic,
        partition,
        offset,
        null,
        `Invalid ${kafkaTopics.messageCreated} event: ${result.error.issues
          .map((issue) => `${issue.path.join('.') || 'message'} ${issue.message}`)
          .join('; ')}`,
      );
      return;
    }

    const event = result.data;
    if (!key || key.toString('utf8') !== event.ticketId) {
      await this.reject(
        topic,
        partition,
        offset,
        null,
        'Kafka message key must exactly match ticketId',
      );
      return;
    }

    const dataSource = await this.pgService.getDataSource();
    await dataSource.transaction(async (manager) => {
      const insertedInbox: Array<{ event_id: string }> = await manager.query(
        `INSERT INTO ai.kafka_inbox (topic, partition, "offset", event_id, rejection_reason)
         VALUES ($1, $2, $3, $4, NULL)
         ON CONFLICT DO NOTHING
         RETURNING event_id`,
        [topic, partition, offset, event.eventId],
      );

      if (insertedInbox.length === 0 || event.payload.authorRole !== 'customer') {
        return;
      }

      await manager.query(
        `INSERT INTO ai.draft_jobs (source_message_id, event_id, ticket_id, payload)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT DO NOTHING`,
        [
          event.payload.id,
          event.eventId,
          event.ticketId,
          JSON.stringify(event.payload),
        ],
      );
    });
  }

  private async reject(
    topic: string,
    partition: number,
    offset: string,
    eventId: string | null,
    reason: string,
  ): Promise<void> {
    const dataSource = await this.pgService.getDataSource();
    await dataSource.transaction((manager) =>
      manager.query(
        `INSERT INTO ai.kafka_inbox (topic, partition, "offset", event_id, rejection_reason)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [topic, partition, offset, eventId, reason],
      ),
    );
  }
}
