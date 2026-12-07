import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PgService } from '../src/platform/db/pg.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let postgresReady: boolean;

  beforeEach(async () => {
    postgresReady = false;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PgService)
      .useValue({ isReady: () => Promise.resolve(postgresReady) })
      .compile();

    app = moduleFixture.createNestApplication();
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
    return request(app.getHttpServer())
      .get('/health/ready')
      .expect(503, { status: 'unavailable' });
  });

  it('reports readiness when PostgreSQL can be reached', () => {
    postgresReady = true;
    return request(app.getHttpServer())
      .get('/health/ready')
      .expect(200, { status: 'ok' });
  });

  afterEach(async () => {
    await app.close();
  });
});
