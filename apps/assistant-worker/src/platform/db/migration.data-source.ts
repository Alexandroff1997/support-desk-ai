import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { createDataSourceOptions } from './data-source.options';

const url = z
  .url({ protocol: /^postgres(?:ql)?$/ })
  .safeParse(process.env.WORKER_MIGRATION_DATABASE_URL);

if (!url.success) {
  throw new Error('WORKER_MIGRATION_DATABASE_URL must be a PostgreSQL URL');
}

export default new DataSource({
  ...createDataSourceOptions(url.data),
  migrations: [join(__dirname, 'migrations', '*.js')],
});
