import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { kafkaTopics, type Draft } from '@support-desk/contracts';
import { Kafka, Partitioners, type Consumer, type Producer } from 'kafkajs';
import type { AppConfig } from '../../config/env.schema';
import { PgService } from '../../platform/db/pg.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { DraftProjectionRepository } from './draft-projection.repository';

interface OutboxRow {
  event_id: string;
  topic: string;
  event_key: string;
  payload: unknown;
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
    private readonly projection: DraftProjectionRepository,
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

  getDraft(ticketId: string): Promise<{ draft: Draft | null }> {
    return this.projection.getDraft(ticketId);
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
            const draft = await this.projection.persistDraftEvent(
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
