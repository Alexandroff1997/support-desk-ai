import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { AssistantWorkerService } from './inbox/assistant-worker.service';
import { BotRunnerService } from './bot/bot-runner.service';
import { DraftJobRepository } from './drafts/draft-job.repository';
import { DraftOutboxService } from './drafts/draft-outbox.service';
import { DraftRunnerService } from './drafts/draft-runner.service';
import { KnowledgeRepository } from './knowledge/knowledge.repository';
import { MessageCreatedProcessor } from './inbox/message-created.processor';
import { SupportClient } from './support/support-client';

@Module({
  imports: [PgModule],
  providers: [
    AssistantWorkerService,
    BotRunnerService,
    MessageCreatedProcessor,
    DraftJobRepository,
    DraftOutboxService,
    DraftRunnerService,
    KnowledgeRepository,
    SupportClient,
  ],
})
export class AssistantWorkerModule {}
