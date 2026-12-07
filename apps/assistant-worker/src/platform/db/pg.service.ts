import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { AppConfig } from '../../config/env.schema';
import { createDataSourceOptions } from './data-source.options';

@Injectable()
export class PgService implements OnApplicationShutdown {
  private readonly logger = new Logger(PgService.name);
  private readonly dataSource?: DataSource;
  private initialization?: Promise<DataSource>;

  constructor(config: ConfigService<AppConfig, true>) {
    const url = config.get('DATABASE_URL', { infer: true });
    if (url) {
      this.dataSource = new DataSource({
        ...createDataSourceOptions(url),
        connectTimeoutMS: 1000,
        extra: { query_timeout: 1000 },
        poolErrorHandler: () => {
          this.logger.warn('Idle PostgreSQL connection failed');
        },
      });
    }
  }

  async isReady(): Promise<boolean> {
    const dataSource = this.dataSource;
    if (!dataSource) {
      return false;
    }

    try {
      this.initialization ??= dataSource
        .initialize()
        .catch((error: unknown) => {
          this.initialization = undefined;
          throw error;
        });
      await this.initialization;
      await dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.initialization?.catch(() => undefined);
    if (this.dataSource?.isInitialized) {
      await this.dataSource.destroy();
    }
  }
}
