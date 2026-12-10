const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const events = require('node:events');
const { createServer } = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { Kafka, logLevel } = require('kafkajs');
const request = require('supertest');
const { DataSource } = require('typeorm');
const { kafkaTopics } = require('@support-desk/contracts');
const {
  FixtureAssistantModel,
  OpenAiAssistantModel,
} = require('../../assistant-worker/dist/modules/assistant-worker/assistant-model');
const {
  indexFixturePolicies,
  KnowledgeRepository,
} = require('../../assistant-worker/dist/modules/assistant-worker/knowledge');
const {
  DraftJobRepository,
} = require('../../assistant-worker/dist/modules/assistant-worker/draft-job.repository');

const apiUrl = process.env.REST_TEST_DATABASE_URL;
const apiMigrator = process.env.REST_TEST_MIGRATION_URL;
const workerUrl = process.env.EVENTS_TEST_WORKER_DATABASE_URL;
const workerMigrator = process.env.EVENTS_TEST_WORKER_MIGRATION_URL;
const brokers = process.env.EVENTS_TEST_KAFKA_BROKERS;
const redisUrl = process.env.REST_TEST_REDIS_URL;
assert.ok(
  apiUrl && apiMigrator && workerUrl && workerMigrator && brokers && redisUrl,
  'Set the test database URLs and Kafka brokers for a disposable Compose project',
);

const token =
  randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
const origin = 'http://localhost:3000';
Object.assign(process.env, {
  NODE_ENV: 'test',
  API_DATABASE_URL: apiUrl,
  REDIS_URL: redisUrl,
  API_ALLOWED_ORIGINS: origin,
  KAFKA_BROKERS: brokers,
  KAFKAJS_LOG_LEVEL: 'NOTHING',
  ASSISTANT_API_TOKEN: token,
  DEMO_SEED: '1',
});

const { AppModule } = require('../dist/app.module');
const { seedDemo } = require('../dist/seed');
const {
  createDataSourceOptions,
} = require('../dist/platform/db/data-source.options');
const {
  RealtimeAdapter,
} = require('../dist/modules/realtime/realtime.adapter');

async function eventually(check, timeout = 35_000) {
  const deadline = Date.now() + timeout;
  let error;
  do {
    try {
      return await check();
    } catch (failure) {
      error = failure;
      await delay(100);
    }
  } while (Date.now() < deadline);
  throw error;
}

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await events.once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

async function jsonBody(request) {
  let body = '';
  for await (const chunk of request) body += chunk;
  return JSON.parse(body);
}

void test(
  'recovers AI leases and delivers grounded drafts through Support API and MCP',
  { timeout: 165_000 },
  async (t) => {
    const apiDb = await new DataSource(
      createDataSourceOptions(apiMigrator),
    ).initialize();
    t.after(() => apiDb.destroy());
    const aiDb = await new DataSource({
      ...createDataSourceOptions(workerMigrator),
      schema: 'ai',
    }).initialize();
    t.after(() => aiDb.destroy());
    await seedDemo();
    await apiDb.query('DELETE FROM support.auth_login_limits');
    const fixture = new FixtureAssistantModel();
    const aiPg = { getDataSource: async () => aiDb };
    const jobs = new DraftJobRepository(aiPg);
    const knowledge = new KnowledgeRepository(aiPg);
    assert.equal(await indexFixturePolicies(aiDb, fixture), 7);
    assert.equal(await indexFixturePolicies(aiDb, fixture), 7);

    for (const [question, source] of [
      ['Сколько занимает доставка посылки?', 'shipping-times'],
      ['Как оформить возврат?', 'returns-window'],
      ['Не проходит оплата картой', 'payment-card'],
      ['Есть ли гарантия?', 'warranty-claim'],
    ]) {
      const rows = await knowledge.find(fixture, question);
      assert.ok(rows.some((row) => row.sourceId === source));
    }
    assert.equal(
      (await knowledge.find(fixture, 'Статус заказа и срок доставки')).length,
      3,
    );
    assert.deepEqual(
      await knowledge.find(fixture, 'Сколько спутников у Юпитера?'),
      [],
    );

    const probes = [randomUUID(), randomUUID()];
    await aiDb.query(
      `INSERT INTO ai.draft_jobs (source_message_id, event_id, ticket_id, payload, available_at)
       VALUES ($1, $3, $4, '{}', '2000-01-01'), ($2, $5, $4, '{}', '2000-01-02')`,
      [...probes, randomUUID(), randomUUID(), randomUUID()],
    );
    const lock = aiDb.createQueryRunner();
    await lock.startTransaction();
    try {
      await lock.query(
        'SELECT 1 FROM ai.draft_jobs WHERE source_message_id = $1 FOR UPDATE',
        [probes[0]],
      );
      const unlocked = await jobs.claim();
      assert.equal(unlocked?.sourceMessageId, probes[1]);
      await aiDb.query(
        "ALTER TABLE ai.draft_outbox ADD CONSTRAINT assistant_test_rollback CHECK (payload->'payload'->>'text' <> 'Rollback probe')",
      );
      try {
        const draftId = randomUUID();
        await assert.rejects(
          jobs.complete(
            unlocked,
            {
              id: draftId,
              sourceMessageId: probes[1],
              text: 'Rollback probe',
              createdAt: new Date().toISOString(),
            },
            { probe: true },
          ),
          /assistant_test_rollback/,
        );
        const [row] = await aiDb.query(
          'SELECT status, lease_token, result FROM ai.draft_jobs WHERE source_message_id = $1',
          [probes[1]],
        );
        assert.deepEqual(row, {
          status: 'processing',
          lease_token: unlocked.leaseToken,
          result: null,
        });
        assert.deepEqual(
          await aiDb.query('SELECT id FROM ai.drafts WHERE id = $1', [draftId]),
          [],
        );
      } finally {
        await aiDb.query(
          'ALTER TABLE ai.draft_outbox DROP CONSTRAINT assistant_test_rollback',
        );
      }
    } finally {
      await lock.rollbackTransaction();
      await lock.release();
      await aiDb.query(
        'DELETE FROM ai.draft_jobs WHERE source_message_id = ANY($1::uuid[])',
        [probes],
      );
    }

    const api = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    api.useWebSocketAdapter(new RealtimeAdapter(api, [origin]));
    await api.listen(0, '127.0.0.1');
    const baseUrl = await api.getUrl();
    const http = request(api.getHttpServer());
    const producer = new Kafka({
      brokers: brokers.split(','),
      logLevel: logLevel.NOTHING,
    }).producer({ allowAutoTopicCreation: false });

    let pausedSource;
    const toolFailures = new Map();
    const toolCalls = new Map();
    const proxy = createServer(async (req, res) => {
      try {
        if (pausedSource && req.url.includes(pausedSource)) return;
        const body = req.method === 'POST' ? await jsonBody(req) : undefined;
        if (
          req.url === '/internal/assistant/mcp' &&
          body?.method === 'tools/call'
        ) {
          const source = req.headers['x-source-message-id'];
          toolCalls.set(source, (toolCalls.get(source) ?? 0) + 1);
          const number = body.params.arguments.orderNumber;
          const failures = toolFailures.get(number) ?? 0;
          if (failures > 0) {
            toolFailures.set(number, failures - 1);
            res.writeHead(503).end();
            return;
          }
        }
        const headers = { ...req.headers };
        delete headers.host;
        delete headers['content-length'];
        delete headers.connection;
        const upstream = await fetch(new URL(req.url, baseUrl), {
          method: req.method,
          headers,
          body: JSON.stringify(body),
        });
        res.writeHead(upstream.status, {
          'Content-Type': upstream.headers.get('content-type') || 'text/plain',
        });
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch {
        res.writeHead(500).end();
      }
    });
    const proxyUrl = await listen(proxy);
    let providerFailures = 0;
    const noSearchQuestion =
      'Где моя посылка? Сколько времени занимает доставка?';
    const refusedQuestion = 'Проверьте условия гарантии.';
    const ungroundedQuestion = 'Есть новости по заказу №1042?';
    const invalidJsonQuestion = 'Что делать, если оплата отклонена?';
    const delayedQuestion = 'Как оплатить заказ картой?';
    let delayedGenerationCount = 0;
    let delayedResponse;
    let releaseDelayedResponse;
    const orderRequests = [];
    const provider = createServer(async (req, res) => {
      try {
        const body = await jsonBody(req);
        if (providerFailures > 0 && req.url === '/v1/embeddings') {
          providerFailures--;
          res.writeHead(503).end();
          return;
        }
        let result;
        if (req.url === '/v1/embeddings') {
          const embedding =
            body.input === noSearchQuestion
              ? fixture.policyEmbedding('unrelated')
              : await fixture.embed(body.input);
          result = { data: [{ embedding }] };
        } else {
          const { question } = JSON.parse(body.messages[1].content);
          const message = { role: 'assistant', content: null };
          let finishReason = 'stop';
          if (question === noSearchQuestion) {
            orderRequests.push(body);
            if (body.tools) {
              finishReason = 'tool_calls';
              message.tool_calls = [
                {
                  id: 'call_order_from_provider',
                  type: 'function',
                  function: {
                    name: 'getOrderStatus',
                    arguments: '{"orderNumber":1042}',
                  },
                },
              ];
            } else {
              message.content = JSON.stringify({
                text: 'Заказ №1042 отправлен.',
                citationIds: [],
                needsHuman: false,
              });
            }
          } else if (question === refusedQuestion) {
            message.refusal = 'Cannot answer';
          } else if (question === ungroundedQuestion) {
            message.content = JSON.stringify({
              text: 'Ваш заказ №1042 отправлен.',
              citationIds: ['orders-status'],
              needsHuman: false,
            });
          } else if (question === invalidJsonQuestion) {
            message.content = '{broken';
          } else if (question === delayedQuestion) {
            const attempt = ++delayedGenerationCount;
            if (attempt === 1) {
              delayedResponse = res;
              await new Promise((resolve) => {
                releaseDelayedResponse = resolve;
                res.once('close', resolve);
              });
              if (res.destroyed) return;
            }
            message.content = JSON.stringify({
              text:
                attempt === 1
                  ? 'Поздний черновик.'
                  : 'Проверьте лимит карты в приложении банка.',
              citationIds: ['payment-card'],
              needsHuman: false,
            });
          } else {
            message.content = JSON.stringify({
              text: 'Проверьте лимит карты и подтверждение в приложении банка.',
              citationIds: ['payment-card'],
              needsHuman: false,
            });
          }
          result = {
            model: 'fixture-chat-2026-12-11',
            choices: [{ finish_reason: finishReason, message }],
          };
        }
        res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(result));
      } catch {
        res.writeHead(500).end();
      }
    });
    const providerUrl = await listen(provider);
    const children = [];
    async function startWorker(env = {}) {
      const reservation = createServer();
      const workerUrlForPort = await listen(reservation);
      await close(reservation);
      const child = spawn(
        process.execPath,
        ['../../apps/assistant-worker/dist/main.js'],
        {
          env: {
            ...process.env,
            WORKER_DATABASE_URL: workerUrl,
            WORKER_PORT: new URL(workerUrlForPort).port,
            ASSISTANT_API_URL: proxyUrl,
            AI_MODE: 'fixture',
            ...env,
          },
          stdio: ['ignore', 'ignore', 'pipe'],
        },
      );
      child.stderr
        .setEncoding('utf8')
        .on('data', (data) => t.diagnostic(data.trim()));
      children.push(child);
      return child;
    }

    async function stopWorker(child, signal = 'SIGTERM') {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const stopped = events.once(child, 'exit');
      child.kill(signal);
      const ended = await Promise.race([
        stopped.then(() => true),
        delay(15_000, false, { ref: false }),
      ]);
      if (!ended) {
        child.kill('SIGKILL');
        await stopped;
        assert.fail('Worker did not stop after SIGTERM');
      }
    }

    t.after(async () => {
      for (const child of children) await stopWorker(child);
      await Promise.all([
        producer.disconnect(),
        close(proxy),
        close(provider),
        api.close(),
      ]);
    });

    async function login(name) {
      const response = await http
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({
          email: name + '@example.test',
          password: process.env.DEMO_PASSWORD ?? 'SupportDeskDemo123!',
        })
        .expect(200);
      return response.headers['set-cookie'][0].split(';')[0];
    }

    const customer = await login('customer1');
    const outsider = await login('customer2');
    const agent = await login('agent1');
    const post = (url, cookie) =>
      http.post(url).set('Origin', origin).set('Cookie', cookie);
    const get = (url, cookie) => http.get(url).set('Cookie', cookie);
    async function ticket(owner, orderNumber) {
      const { body } = await post('/api/tickets', owner)
        .send({
          subject: 'Assistant integration',
          description: 'Check accurate drafted replies',
          orderNumber,
        })
        .expect(201);
      const path = '/api/tickets/' + body.id;
      await post(path + '/claim', agent).expect(200);
      return { id: body.id, path };
    }

    async function send(ticket, cookie, text) {
      const { body } = await post(ticket.path + '/messages', cookie)
        .send({ clientMessageId: randomUUID(), text })
        .expect(201);
      return body;
    }

    async function job(sourceMessageId) {
      const [row] = await aiDb.query(
        'SELECT * FROM ai.draft_jobs WHERE source_message_id = $1',
        [sourceMessageId],
      );
      return row;
    }

    function awaitDraft(ticket, message) {
      return eventually(async () => {
        const { body } = await get(ticket.path + '/draft', agent).expect(200);
        if (body.draft?.sourceMessageId !== message.id) {
          const row = await job(message.id);
          assert.fail(
            `Draft pending: job ${row?.status ?? 'missing'}, attempts ${row?.attempts ?? 0}, failure ${row?.failure_code ?? 'none'}`,
          );
        }
        return body.draft;
      });
    }

    async function assertSinglePublication(message, draftId) {
      await eventually(async () => {
        const drafts = await aiDb.query(
          'SELECT id FROM ai.drafts WHERE source_message_id = $1',
          [message.id],
        );
        assert.deepEqual(drafts, [{ id: draftId }]);
        const outbox = await aiDb.query(
          "SELECT payload->'payload'->>'id' AS id, published_at FROM ai.draft_outbox WHERE payload->'payload'->>'sourceMessageId' = $1",
          [message.id],
        );
        assert.equal(outbox.length, 1);
        assert.equal(outbox[0].id, draftId);
        assert.ok(outbox[0].published_at);
      });
    }

    const owned = await ticket(customer, 1042);
    const trigger = await send(
      owned,
      customer,
      'Моя посылка уже отправлена? Сколько обычно занимает доставка?',
    );
    const contextUrl = '/internal/assistant/tickets/' + owned.id + '/context';
    await get(contextUrl + '?sourceMessageId=' + trigger.id, agent).expect(401);
    const mcp = await http
      .post('/internal/assistant/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Authorization', 'Bearer ' + token)
      .set('X-Ticket-Id', owned.id)
      .set('X-Source-Message-Id', trigger.id)
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'getOrderStatus',
          arguments: { orderNumber: 1042 },
        },
      })
      .expect(200);
    assert.deepEqual(mcp.body.result?.structuredContent, {
      orderNumber: 1042,
      status: 'shipped',
    });
    pausedSource = trigger.id;
    const abandoned = await startWorker();
    const old = await eventually(async () => {
      const row = await job(trigger.id);
      assert.equal(row?.status, 'processing');
      return row;
    });
    await stopWorker(abandoned, 'SIGKILL');
    pausedSource = undefined;
    await aiDb.query(
      "UPDATE ai.draft_jobs SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE source_message_id = $1",
      [trigger.id],
    );
    assert.equal(
      await jobs.complete(
        {
          sourceMessageId: trigger.id,
          ticketId: owned.id,
          leaseToken: old.lease_token,
          attempts: 1,
          payload: old.payload,
        },
        {
          id: randomUUID(),
          sourceMessageId: trigger.id,
          text: 'Expired result',
          createdAt: new Date().toISOString(),
        },
        {},
      ),
      false,
    );

    const worker = await startWorker();
    const draft = await awaitDraft(owned, trigger);
    assert.match(draft.text, /Заказ №1042 отправлен/u);
    assert.match(draft.text, /от 2 до 5 рабочих дней после отправки/u);
    assert.deepEqual(
      draft.citations.map(({ sourceId }) => sourceId),
      ['shipping-times'],
    );
    assert.equal(draft.triggerSeq, trigger.seq);
    assert.equal(draft.needsHuman, false);
    assert.ok(draft.citations.every(({ excerpt }) => excerpt?.length));
    const completed = await job(trigger.id);
    assert.equal(completed.attempts, 2);
    assert.equal(toolCalls.get(trigger.id), 1);
    assert.deepEqual(completed.result.order, {
      orderNumber: 1042,
      status: 'shipped',
    });
    assert.equal(completed.result.mode, 'fixture');
    assert.equal(completed.result.model, 'fixture-policy-v1');
    assert.equal(completed.result.embeddingModel, 'fixture-policy-v1');
    assert.equal(completed.result.origin, 'model');
    assert.ok(completed.result.sourceIds.includes('shipping-times'));
    assert.deepEqual(completed.result.citedSourceIds, ['shipping-times']);
    assert.deepEqual(completed.result.tool, {
      name: 'getOrderStatus',
      outcome: 'success',
    });
    assert.ok(
      Number.isInteger(completed.result.durationMs) &&
        completed.result.durationMs >= 0 &&
        completed.result.durationMs < 24_000,
    );
    await get(owned.path + '/draft', customer).expect(403);

    const draftOutbox = await eventually(async () => {
      const [row] = await aiDb.query(
        "SELECT event_id, payload, published_at FROM ai.draft_outbox WHERE payload->'payload'->>'id' = $1",
        [draft.id],
      );
      assert.ok(row?.published_at);
      return row;
    });
    await producer.connect();
    const [messageOutbox] = await apiDb.query(
      "SELECT payload FROM support.outbox WHERE topic = $1 AND payload->'payload'->>'id' = $2",
      [kafkaTopics.messageCreated, trigger.id],
    );
    const replay = { ...messageOutbox.payload, eventId: randomUUID() };
    await producer.send({
      topic: kafkaTopics.messageCreated,
      messages: [messageOutbox.payload, replay].map((payload) => ({
        key: owned.id,
        value: JSON.stringify(payload),
      })),
    });
    await eventually(async () => {
      assert.equal(
        (
          await aiDb.query(
            'SELECT event_id FROM ai.kafka_inbox WHERE event_id = $1',
            [replay.eventId],
          )
        ).length,
        1,
      );
    });
    await assertSinglePublication(trigger, draft.id);
    assert.equal(toolCalls.get(trigger.id), 1);
    const produce = (payload) =>
      producer.send({
        topic: kafkaTopics.draftReady,
        messages: [{ key: owned.id, value: JSON.stringify(payload) }],
      });
    await produce(draftOutbox.payload);
    const reply = await send(owned, agent, draft.text);
    const lateEvent = { ...draftOutbox.payload, eventId: randomUUID() };
    await produce(lateEvent);
    await eventually(async () => {
      const rows = await apiDb.query(
        'SELECT event_id FROM support.kafka_inbox WHERE event_id = ANY($1::uuid[])',
        [[draftOutbox.event_id, lateEvent.eventId]],
      );
      assert.equal(rows.length, 2);
    });
    const [saved] = await apiDb.query(
      'SELECT id FROM support.ticket_drafts WHERE ticket_id = $1',
      [owned.id],
    );
    assert.equal(saved.id, draft.id);
    await get(owned.path + '/draft', agent).expect(200, { draft: null });
    const { body: history } = await get(
      owned.path + '/messages',
      customer,
    ).expect(200);
    assert.deepEqual(
      history.items.map((message) => message.id),
      [trigger.id, reply.id],
    );
    const { body: context } = await http
      .get(contextUrl)
      .query({ sourceMessageId: trigger.id })
      .set('Authorization', 'Bearer ' + token)
      .expect(200);
    assert.equal(context.triggerSeq, trigger.seq);
    assert.deepEqual(
      context.messages.map((message) => message.id),
      [trigger.id],
    );

    const foreign = await ticket(outsider);
    const foreignMessage = await send(foreign, outsider, 'Где заказ 1042?');
    assert.match(
      (await awaitDraft(foreign, foreignMessage)).text,
      /Не удалось найти/u,
    );
    assert.deepEqual((await job(foreignMessage.id)).result.order, {
      code: 'ORDER_NOT_FOUND',
    });
    assert.equal(
      (await job(foreignMessage.id)).result.template,
      'order-not-found',
    );
    await http
      .get(contextUrl)
      .query({ sourceMessageId: foreignMessage.id })
      .set('Authorization', 'Bearer ' + token)
      .expect(404);

    await stopWorker(worker);
    const retriedToolTicket = await ticket(customer, 1042);
    toolFailures.set(1042, 1);
    const retryTool = await send(
      retriedToolTicket,
      customer,
      'Где заказ 1042?',
    );
    const retryWorker = await startWorker();
    const statusDraft = await awaitDraft(retriedToolTicket, retryTool);
    assert.match(statusDraft.text, /отправлен/u);
    assert.deepEqual(statusDraft.citations, []);
    assert.equal(statusDraft.needsHuman, false);
    assert.equal((await job(retryTool.id)).attempts, 2);
    assert.equal(toolCalls.get(retryTool.id), 2);
    await assertSinglePublication(retryTool, statusDraft.id);

    const missing = await send(foreign, outsider, 'Где моя посылка?');
    const missingDraft = await awaitDraft(foreign, missing);
    assert.match(missingDraft.text, /Уточните, пожалуйста, номер заказа/u);
    assert.equal(missingDraft.needsHuman, true);
    assert.equal(toolCalls.get(missing.id), undefined);
    assert.equal(
      (await job(missing.id)).result.template,
      'missing-order-number',
    );

    const missingOrder = await send(foreign, outsider, 'Где заказ №9999?');
    assert.equal((await awaitDraft(foreign, missingOrder)).needsHuman, true);
    assert.deepEqual((await job(missingOrder.id)).result.order, {
      code: 'ORDER_NOT_FOUND',
    });

    toolFailures.set(1048, 3);
    const unavailableTicket = await ticket(customer, 1048);
    const unavailableTool = await send(
      unavailableTicket,
      customer,
      'Где моя посылка? Сколько обычно занимает доставка?',
    );
    const manualDraft = await awaitDraft(unavailableTicket, unavailableTool);
    assert.match(manualDraft.text, /Статус заказа оператор проверит вручную/u);
    assert.match(manualDraft.text, /от 2 до 5 рабочих дней после отправки/u);
    assert.equal(manualDraft.needsHuman, true);
    assert.deepEqual(
      manualDraft.citations.map(({ sourceId }) => sourceId),
      ['shipping-times'],
    );
    const unavailableJob = await job(unavailableTool.id);
    assert.equal(unavailableJob.attempts, 3);
    assert.equal(unavailableJob.result.origin, 'template');
    assert.equal(unavailableJob.result.model, null);
    assert.equal(unavailableJob.result.embeddingModel, 'fixture-policy-v1');
    assert.deepEqual(unavailableJob.result.tool, {
      name: 'getOrderStatus',
      outcome: 'unavailable',
    });
    assert.equal(unavailableJob.result.template, 'order-tool-unavailable');
    assert.equal(toolCalls.get(unavailableTool.id), 3);
    await get(unavailableTicket.path + '/draft', customer).expect(403);

    const unrelated = await send(
      foreign,
      outsider,
      'Сколько спутников у Юпитера?',
    );
    const unsourced = await awaitDraft(foreign, unrelated);
    assert.deepEqual(unsourced.citations, []);
    assert.equal(unsourced.needsHuman, true);
    assert.match(unsourced.text, /Уточните/u);
    assert.equal((await job(unrelated.id)).result.template, 'no-evidence');
    await stopWorker(retryWorker);

    const stubKey = 'local-integration-test';
    await indexFixturePolicies(
      aiDb,
      new OpenAiAssistantModel(stubKey, 'fixture-chat', providerUrl + '/v1/'),
    );
    const payment = await send(
      foreign,
      outsider,
      'Почему не проходит оплата картой?',
    );
    providerFailures = 1;
    const openAiEnv = {
      AI_MODE: 'openai',
      OPENAI_API_KEY: stubKey,
      AI_OPENAI_BASE_URL: providerUrl + '/v1/',
      AI_OPENAI_MODEL: 'fixture-chat',
    };
    const openAiWorker = await startWorker(openAiEnv);
    const paymentDraft = await awaitDraft(foreign, payment);
    assert.deepEqual(
      paymentDraft.citations.map((citation) => citation.sourceId),
      ['payment-card'],
    );
    assert.equal((await job(payment.id)).attempts, 2);
    const paymentTrace = (await job(payment.id)).result;
    assert.equal(paymentTrace.mode, 'openai');
    assert.equal(paymentTrace.model, 'fixture-chat-2026-12-11');
    assert.equal(paymentTrace.embeddingModel, 'text-embedding-3-small:256');
    assert.equal(paymentTrace.tool, null);

    const openAiOrder = await ticket(customer, 1042);
    const earlier = await send(openAiOrder, agent, 'Уточняем детали доставки.');
    const partial = await send(openAiOrder, customer, noSearchQuestion);
    const partialDraft = await awaitDraft(openAiOrder, partial);
    assert.match(partialDraft.text, /Заказ №1042 отправлен/u);
    assert.match(
      partialDraft.text,
      /Срок доставки оператор проверит отдельно/u,
    );
    assert.deepEqual(partialDraft.citations, []);
    assert.equal(partialDraft.needsHuman, true);
    assert.equal(toolCalls.get(partial.id), 1);
    assert.equal(orderRequests.length, 2);
    assert.equal(orderRequests[0].tools[0].function.name, 'getOrderStatus');
    const firstInput = JSON.parse(orderRequests[0].messages[1].content);
    assert.equal(firstInput.linkedOrderNumber, 1042);
    assert.deepEqual(firstInput.history, [
      { authorRole: 'agent', text: earlier.text },
    ]);
    assert.deepEqual(firstInput.sources, []);
    assert.equal(orderRequests[1].tools, undefined);
    assert.deepEqual(orderRequests[1].messages.at(-1), {
      role: 'tool',
      tool_call_id: 'call_order_from_provider',
      content: JSON.stringify({ orderNumber: 1042, status: 'shipped' }),
    });

    const refused = await send(foreign, outsider, refusedQuestion);
    const refusalDraft = await awaitDraft(foreign, refused);
    assert.equal(refusalDraft.needsHuman, true);
    assert.match(refusalDraft.text, /Оператор проверит обращение/u);
    assert.equal((await job(refused.id)).result.template, 'model-refusal');

    const ungrounded = await send(openAiOrder, customer, ungroundedQuestion);
    const ungroundedDraft = await awaitDraft(openAiOrder, ungrounded);
    assert.doesNotMatch(ungroundedDraft.text, /отправлен/u);
    assert.equal(ungroundedDraft.needsHuman, true);
    assert.equal(toolCalls.get(ungrounded.id), undefined);
    assert.equal(
      (await job(ungrounded.id)).result.template,
      'order-status-unverified',
    );

    const invalidJson = await send(foreign, outsider, invalidJsonQuestion);
    await eventually(async () => {
      const failed = await job(invalidJson.id);
      assert.equal(failed?.status, 'failed');
      assert.equal(failed.attempts, 3);
      assert.equal(failed.failure_code, 'Invalid provider draft');
    });
    await get(foreign.path + '/draft', agent).expect(200, { draft: null });

    const delayedTicket = await ticket(customer);
    const delayed = await send(delayedTicket, customer, delayedQuestion);
    await eventually(() => assert.ok(releaseDelayedResponse));
    try {
      const firstAttempt = await job(delayed.id);
      assert.equal(firstAttempt.attempts, 1);
      assert.equal(firstAttempt.status, 'processing');
      await aiDb.query(
        "UPDATE ai.draft_jobs SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE source_message_id = $1",
        [delayed.id],
      );
      await startWorker(openAiEnv);
      await eventually(() => assert.equal(delayedGenerationCount, 2));
      assert.equal(delayedResponse.destroyed, false);
    } finally {
      releaseDelayedResponse?.();
    }
    const replacement = await awaitDraft(delayedTicket, delayed);
    await stopWorker(openAiWorker);
    assert.equal(replacement.text, 'Проверьте лимит карты в приложении банка.');
    assert.equal((await job(delayed.id)).attempts, 2);
    await assertSinglePublication(delayed, replacement.id);

    providerFailures = 3;
    const unavailable = await send(
      foreign,
      outsider,
      'Платёж всё ещё не проходит',
    );
    await eventually(async () => {
      const failed = await job(unavailable.id);
      assert.equal(failed?.status, 'failed');
      assert.equal(failed.attempts, 3);
      assert.equal(failed.result, null);
      assert.equal(failed.failure_code, 'Provider HTTP 503');
    });
    await get(foreign.path + '/draft', agent).expect(200, { draft: null });
  },
);
