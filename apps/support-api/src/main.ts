import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import type { AppConfig } from './config/env.schema';
import { RealtimeAdapter } from './modules/realtime/realtime.adapter';
import { configureOpenApi } from './platform/http/openapi';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
  if (config.get('TRUST_PROXY', { infer: true })) app.set('trust proxy', 1);
  const origins = config.get('ALLOWED_ORIGINS', { infer: true });
  app.enableCors({
    origin: origins,
    credentials: true,
  });
  app.useWebSocketAdapter(new RealtimeAdapter(app, origins));
  app.enableShutdownHooks();
  configureOpenApi(app);
  await app.listen(config.get('PORT', { infer: true }));
}
void bootstrap();
