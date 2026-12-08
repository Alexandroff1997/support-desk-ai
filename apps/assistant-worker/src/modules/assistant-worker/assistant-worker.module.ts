import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { AssistantWorkerService } from './assistant-worker.service';
import { MessageCreatedProcessor } from './message-created.processor';

@Module({
  imports: [PgModule],
  providers: [AssistantWorkerService, MessageCreatedProcessor],
})
export class AssistantWorkerModule {}
