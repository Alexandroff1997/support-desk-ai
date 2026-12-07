import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { HealthController } from './health.controller';

@Module({
  imports: [PgModule],
  controllers: [HealthController],
})
export class HealthModule {}
