import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, type Consumer } from 'kafkajs';
import { kafkaTopics } from '@support-desk/contracts';
import type { AppConfig } from '../../../config/env.schema';
import { MessageCreatedProcessor } from './message-created.processor';

const reconnectDelayMs = 5_000;

@Injectable()
export class AssistantWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AssistantWorkerService.name);
  private readonly brokers: string[];
  private stopping = false;
  private currentConsumer?: Consumer;
  private consumerConnected = false;
  private runLoop?: Promise<void>;
  private reconnectTimer?: NodeJS.Timeout;
  private resolveReconnect?: () => void;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly processor: MessageCreatedProcessor,
  ) {
    this.brokers = config.get('KAFKA_BROKERS', { infer: true }) ?? [];
  }

  onApplicationBootstrap(): void {
    if (this.brokers.length === 0) {
      this.logger.log(
        'Kafka consumer disabled: KAFKA_BROKERS is not configured',
      );
      return;
    }

    this.runLoop = this.consumeUntilStopped();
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
    if (consumer && this.consumerConnected) {
      this.consumerConnected = false;
      await consumer.stop().catch(() => undefined);
      await consumer.disconnect().catch(() => undefined);
    }

    await this.runLoop;
  }

  private async consumeUntilStopped(): Promise<void> {
    while (!this.stopping) {
      const kafka = new Kafka({
        clientId: 'support-desk-assistant-worker',
        brokers: this.brokers,
        connectionTimeout: 3_000,
        requestTimeout: 5_000,
        retry: { initialRetryTime: 500, retries: 2 },
      });
      const consumer = kafka.consumer({
        groupId: 'support-desk-assistant-worker',
        sessionTimeout: 10_000,
        heartbeatInterval: 3_000,
        retry: { restartOnFailure: () => Promise.resolve(false) },
      });
      this.currentConsumer = consumer;

      try {
        await consumer.connect();
        this.consumerConnected = true;
        if (this.stopping) {
          this.consumerConnected = false;
          await consumer.disconnect().catch(() => undefined);
          continue;
        }

        await consumer.subscribe({
          topic: kafkaTopics.messageCreated,
          fromBeginning: true,
        });
        if (this.stopping) {
          if (this.consumerConnected) {
            this.consumerConnected = false;
            await consumer.disconnect().catch(() => undefined);
          }
          continue;
        }

        const stopped = new Promise<void>((resolve) => {
          consumer.on(consumer.events.STOP, () => {
            if (this.stopping) resolve();
          });
          consumer.on(consumer.events.CRASH, () => resolve());
        });
        await consumer.run({
          autoCommit: false,
          eachMessage: async ({ topic, partition, message }) => {
            await this.processor.process(
              topic,
              partition,
              message.offset,
              message.key,
              message.value,
            );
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
          this.logger.error(
            `Kafka consumer unavailable; retrying in ${reconnectDelayMs}ms`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      if (this.stopping) {
        if (this.consumerConnected) {
          this.consumerConnected = false;
          await consumer.disconnect().catch(() => undefined);
        }
      } else {
        await consumer.disconnect().catch(() => undefined);
        this.consumerConnected = false;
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
      }, reconnectDelayMs);
    });
  }
}
