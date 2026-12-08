import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PgModule } from '../../platform/db/pg.module';
import { RedisModule } from '../../platform/redis/redis.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [AuthModule, PgModule, RedisModule],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
