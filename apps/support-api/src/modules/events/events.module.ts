import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { DraftProjectionRepository } from './draft-projection.repository';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [AuthModule, PgModule, RealtimeModule],
  controllers: [EventsController],
  providers: [EventsService, DraftProjectionRepository],
})
export class EventsModule {}
