import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PgService } from '../src/platform/db/pg.service';
import { configureOpenApi } from '../src/platform/http/openapi';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let postgresReady: boolean;
  let isPostgresReady: jest.Mock<Promise<boolean>, []>;

  beforeEach(async () => {
    postgresReady = false;
    isPostgresReady = jest.fn(() => Promise.resolve(postgresReady));
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PgService)
      .useValue({ isReady: isPostgresReady })
      .compile();

    app = moduleFixture.createNestApplication();
    configureOpenApi(app);
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('reports that the process is live', () => {
    return request(app.getHttpServer())
      .get('/health/live')
      .expect(200, { status: 'ok' });
  });

  it('reports unavailable readiness when PostgreSQL is unavailable', () => {
    return request(app.getHttpServer()).get('/health/ready').expect(503, {
      code: 'SERVICE_UNAVAILABLE',
      message: 'Service unavailable',
    });
  });

  it('reports readiness when PostgreSQL can be reached', () => {
    postgresReady = true;
    return request(app.getHttpServer())
      .get('/health/ready')
      .expect(200, { status: 'ok' });
  });

  it('rejects an undocumented readiness query before checking PostgreSQL', async () => {
    postgresReady = true;
    await request(app.getHttpServer())
      .get('/health/ready?unexpected=1')
      .expect(400, { code: 'VALIDATION_ERROR', message: 'Invalid request' });
    expect(isPostgresReady).not.toHaveBeenCalled();
  });

  it('uses the same error contract for unknown routes', () => {
    return request(app.getHttpServer())
      .get('/api/unknown')
      .expect(404, { code: 'NOT_FOUND', message: 'Resource not found' });
  });

  it('documents only registered API routes and their real responses', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(Object.keys(body.paths).sort()).toEqual([
      '/',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/categories',
      '/api/me',
      '/api/orders',
      '/api/tickets',
      '/api/tickets/mine',
      '/api/tickets/queue',
      '/api/tickets/{ticketId}',
      '/api/tickets/{ticketId}/bot-action',
      '/api/tickets/{ticketId}/claim',
      '/api/tickets/{ticketId}/close',
      '/api/tickets/{ticketId}/draft',
      '/api/tickets/{ticketId}/messages',
      '/api/tickets/{ticketId}/presence',
      '/api/tickets/{ticketId}/resolution',
      '/health/live',
      '/health/ready',
    ]);
    expect(
      body.paths['/'].get.responses['200'].content['text/html'].schema,
    ).toEqual({ type: 'string' });
    expect(body.paths['/api/tickets/{ticketId}/bot-action'].post.responses['200']).toBeDefined();
    const readiness = body.paths['/health/ready'].get.responses;
    for (const status of ['400', '503']) {
      const response = readiness[status].content['application/json'].schema;
      expect(response).toMatchObject({
        type: 'object',
        additionalProperties: false,
        required: ['code', 'message'],
        properties: {
          code: {
            enum: expect.arrayContaining([
              'VALIDATION_ERROR',
              'SERVICE_UNAVAILABLE',
            ]),
          },
          message: { type: 'string' },
        },
      });
    }
    expect(body.components.securitySchemes.sid).toEqual({
      type: 'apiKey',
      in: 'cookie',
      name: 'sid',
    });
  });

  afterEach(async () => {
    await app?.close();
  });
});
