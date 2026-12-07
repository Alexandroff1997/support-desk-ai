import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from 'redis';
import type { AppConfig } from '../../config/env.schema';

@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  readonly client: ReturnType<typeof createClient> | undefined;

  constructor(config: ConfigService<AppConfig, true>) {
    const url = config.get('REDIS_URL', { infer: true });
    if (url) {
      this.client = createClient({
        url,
        disableOfflineQueue: true,
        socket: { connectTimeout: 1000 },
      });
      this.client.on('error', () => {
        this.logger.warn('Redis connection failed');
      });
    }
  }

  onModuleInit(): void {
    // Redis reconnects in the background and reports errors through the listener.
    void this.client?.connect().catch(() => undefined);
  }

  onApplicationShutdown(): void {
    if (this.client?.isOpen) {
      this.client.destroy();
    }
  }
}
