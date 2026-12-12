import { Module } from '@nestjs/common';
import { PgModule } from '../../platform/db/pg.module';
import { BotModule } from '../bot/bot.module';
import { InternalController } from './internal.controller';
import { InternalService } from './internal.service';

@Module({
  imports: [PgModule, BotModule],
  controllers: [InternalController],
  providers: [InternalService],
})
export class InternalModule {}
