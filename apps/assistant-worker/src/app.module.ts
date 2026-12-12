import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.schema';
import { HealthModule } from './modules/health/health.module';
import { AssistantWorkerModule } from './modules/assistant-worker/assistant-worker.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      skipProcessEnv: true,
      validate: validateEnv,
    }),
    HealthModule,
    AssistantWorkerModule,
  ],
})
export class AppModule {}
