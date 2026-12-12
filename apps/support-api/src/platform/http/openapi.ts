import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiErrorSchema, sessionCookieName } from '@support-desk/contracts';

export function configureOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Support Desk AI API')
    .setVersion('1.0')
    .addCookieAuth(sessionCookieName, { type: 'apiKey' }, sessionCookieName)
    .addGlobalResponse({
      status: 500,
      description: 'Internal server error',
      standardSchema: apiErrorSchema,
    })
    .build();

  SwaggerModule.setup('api/docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
