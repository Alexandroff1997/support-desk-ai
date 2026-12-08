import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { AuthModule } from '../auth/auth.module';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

@Module({
  imports: [AuthModule, PgModule],
  controllers: [MessagesController],
  providers: [MessagesService],
})
export class MessagesModule {}
