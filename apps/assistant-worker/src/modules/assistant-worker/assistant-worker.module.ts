import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { AssistantWorkerService } from './assistant-worker.service';
import { DraftJobRepository } from './draft-job.repository';
import { DraftOutboxService } from './draft-outbox.service';
import { DraftRunnerService } from './draft-runner.service';
import { KnowledgeRepository } from './knowledge';
import { MessageCreatedProcessor } from './message-created.processor';
import { SupportClient } from './support-client';

@Module({
  imports: [PgModule],
  providers: [
    AssistantWorkerService,
    MessageCreatedProcessor,
    DraftJobRepository,
    DraftOutboxService,
    DraftRunnerService,
    KnowledgeRepository,
    SupportClient,
  ],
})
export class AssistantWorkerModule {}
