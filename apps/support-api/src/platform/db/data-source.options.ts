import type { DataSourceOptions } from 'typeorm';

export function createDataSourceOptions(url: string) {
  return {
    type: 'postgres',
    url,
    schema: 'support',
    synchronize: false,
    migrationsRun: false,
    migrationsTableName: 'typeorm_migrations',
    installExtensions: false,
  } satisfies DataSourceOptions;
}
