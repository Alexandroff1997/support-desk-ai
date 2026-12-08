import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { AppConfig } from './config/env.schema';
import { RealtimeAdapter } from './modules/realtime/realtime.adapter';
import { configureOpenApi } from './platform/http/openapi';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);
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
