import { Module } from '@nestjs/common';
import { RedisModule } from '../../platform/redis/redis.module';
import { AuthModule } from '../auth/auth.module';
import { TicketsModule } from '../tickets/tickets.module';
import { PresenceController } from './presence.controller';
import { PresenceService } from './presence.service';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [AuthModule, TicketsModule, RedisModule],
  controllers: [PresenceController],
  providers: [PresenceService, RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
