import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Partitioners, type Producer } from 'kafkajs';
import type { AppConfig } from '../../../config/env.schema';
import { PgService } from '../../../platform/db/pg.service';

interface OutboxRow {
  event_id: string;
  topic: string;
  event_key: string;
  payload: unknown;
}

const idleDelayMs = 250;
const retryDelayMs = 1_000;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function serialize(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

@Injectable()
export class DraftOutboxService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DraftOutboxService.name);
  private readonly producer?: Producer;
  private stopping = false;
  private producerReady = false;
  private relayTask?: Promise<void>;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly pg: PgService,
  ) {
    const brokers = config.get('KAFKA_BROKERS', { infer: true }) ?? [];
    const assistantToken = config.get('ASSISTANT_API_TOKEN', { infer: true });
    if (brokers.length > 0 && assistantToken) {
      const kafka = new Kafka({
        clientId: 'support-desk-assistant-worker',
        brokers,
        connectionTimeout: 3_000,
        requestTimeout: 5_000,
        retry: { initialRetryTime: 500, retries: 2 },
      });
      this.producer = kafka.producer({
        allowAutoTopicCreation: false,
        createPartitioner: Partitioners.DefaultPartitioner,
      });
    }
  }

  onApplicationBootstrap(): void {
    if (this.producer) this.relayTask = this.relayLoop();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.relayTask;
    await this.producer?.disconnect().catch(() => undefined);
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
          `AI draft outbox relay retry: ${this.errorMessage(error)}`,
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
      const rows = await manager.query<OutboxRow[]>(
        `SELECT event_id, topic, event_key, payload
           FROM ai.draft_outbox
          WHERE published_at IS NULL
          ORDER BY created_at, event_id
          LIMIT 1
          FOR UPDATE SKIP LOCKED`,
      );
      const event = rows[0];
      if (!event) return false;

      await this.producer!.send({
        topic: event.topic,
        acks: -1,
        messages: [
          {
            key: event.event_key,
            value: serialize(event.payload),
            headers: { event_id: event.event_id },
          },
        ],
      });
      await manager.query(
        `UPDATE ai.draft_outbox
            SET published_at = clock_timestamp()
          WHERE event_id = $1`,
        [event.event_id],
      );
      return true;
    });
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
