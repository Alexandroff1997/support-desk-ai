const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { promisify } = require('node:util');
const { NestFactory } = require('@nestjs/core');
const { kafkaTopics, socketEvents } = require('@support-desk/contracts');
const { Kafka, logLevel } = require('kafkajs');
const { io } = require('socket.io-client');
const request = require('supertest');
const { DataSource } = require('typeorm');

const apiUrl = process.env.REST_TEST_DATABASE_URL;
const apiMigrator = process.env.REST_TEST_MIGRATION_URL;
const workerUrl = process.env.EVENTS_TEST_WORKER_DATABASE_URL;
const workerMigrator = process.env.EVENTS_TEST_WORKER_MIGRATION_URL;
const redisUrl = process.env.REST_TEST_REDIS_URL;
const brokers = process.env.EVENTS_TEST_KAFKA_BROKERS;
const kafkaContainer = process.env.EVENTS_TEST_KAFKA_CONTAINER;
const redisContainer = process.env.EVENTS_TEST_REDIS_CONTAINER;
assert.ok(
  apiUrl &&
    apiMigrator &&
    workerUrl &&
    workerMigrator &&
    redisUrl &&
    brokers &&
    kafkaContainer &&
    redisContainer,
  'Set the test URLs and container IDs for a disposable Compose project',
);

const origin = 'http://localhost:3000';
Object.assign(process.env, {
  NODE_ENV: 'test',
  API_DATABASE_URL: apiUrl,
  WORKER_DATABASE_URL: workerUrl,
  KAFKA_BROKERS: brokers,
  REDIS_URL: redisUrl,
  API_ALLOWED_ORIGINS: origin,
  DEMO_SEED: '1',
});

const { AppModule } = require('../dist/app.module');
const {
  loadWorkerModule,
} = require('../../assistant-worker/test/worker-runtime.cjs');
const WorkerModule = loadWorkerModule();
const {
  RealtimeAdapter,
} = require('../dist/modules/realtime/realtime.adapter');
const {
  createDataSourceOptions,
} = require('../dist/platform/db/data-source.options');
const { seedDemo } = require('../dist/seed');

async function eventually(check, timeout = 45_000) {
  let error;
  const until = Date.now() + timeout;
  do {
    try {
      return await check();
    } catch (failure) {
      error = failure;
    }
    await delay(150);
  } while (Date.now() < until);
  throw error;
}

function socketEvent(socket, event, timeout = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('Socket event timed out: ' + event));
    }, timeout);
    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

async function docker(action, container) {
  await promisify(execFile)('docker', [action, container], { timeout: 30_000 });
}

void test(
  'delivers committed events through Socket.IO and Kafka with replay and broker recovery',
  { timeout: 180_000 },
  async (t) => {
    const apiDb = await new DataSource(
      createDataSourceOptions(apiMigrator),
    ).initialize();
    const workerDb = await new DataSource(
      createDataSourceOptions(workerMigrator),
    ).initialize();
    t.after(() => Promise.all([apiDb.destroy(), workerDb.destroy()]));
    await seedDemo();
    await apiDb.query('DELETE FROM support.auth_login_limits');

    const worker = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
      abortOnError: false,
    });
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    app.useWebSocketAdapter(new RealtimeAdapter(app, [origin]));
    await app.listen(0, '127.0.0.1');
    const baseUrl = await app.getUrl();
    const http = request(app.getHttpServer());
    const sockets = [];
    const producer = new Kafka({
      brokers: brokers.split(','),
      clientId: 'support-desk-events-integration',
      logLevel: logLevel.NOTHING,
      retry: { retries: 2 },
    }).producer({ allowAutoTopicCreation: false });
    t.after(async () => {
      for (const socket of sockets) socket.disconnect();
      await Promise.all([app.close(), worker.close(), producer.disconnect()]);
    });

    async function login(name) {
      const { headers } = await http
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({
          email: name + '@example.test',
          password: process.env.DEMO_PASSWORD ?? 'SupportDeskDemo123!',
        })
        .expect(200);
      return headers['set-cookie'][0].split(';')[0];
    }

    function socketFor(cookie, requestOrigin = origin) {
      const socket = io(baseUrl, {
        autoConnect: false,
        reconnection: false,
        transports: ['websocket'],
        extraHeaders: {
          Origin: requestOrigin,
          ...(cookie ? { Cookie: cookie } : {}),
        },
      });
      sockets.push(socket);
      return socket;
    }

    async function connect(cookie) {
      const socket = socketFor(cookie);
      const connected = socketEvent(socket, 'connect');
      socket.connect();
      await connected;
      return socket;
    }

    const customer = await login('customer1');
    const outsider = await login('customer2');
    const agent = await login('agent1');
    const expiring = await login('agent2');
    const post = (path, cookie) =>
      http.post(path).set('Origin', origin).set('Cookie', cookie);
    const get = (path, cookie) => http.get(path).set('Cookie', cookie);
    const { body: ticket } = await post('/api/tickets', customer)
      .send({
        subject: 'Realtime integration',
        description: 'Check event delivery',
      })
      .expect(201);
    const path = '/api/tickets/' + ticket.id;
    await post(path + '/claim', agent).expect(200);

    for (const socket of [
      socketFor(undefined),
      socketFor(customer, 'https://untrusted.example'),
    ]) {
      const error = socketEvent(socket, 'connect_error');
      socket.connect();
      await error;
      assert.equal(socket.connected, false);
    }

    const customerSocket = await connect(customer);
    const agentSocket = await connect(agent);
    const outsiderSocket = await connect(outsider);
    const subscribe = (socket) =>
      socket
        .timeout(3000)
        .emitWithAck(socketEvents.subscribe, { ticketId: ticket.id });
    assert.deepEqual(await subscribe(customerSocket), {
      ok: true,
      ticketId: ticket.id,
    });
    assert.deepEqual(await subscribe(agentSocket), {
      ok: true,
      ticketId: ticket.id,
    });
    assert.equal((await subscribe(outsiderSocket)).error.code, 'NOT_FOUND');
    let outsiderMessages = 0;
    outsiderSocket.on(socketEvents.messageCreated, () => outsiderMessages++);
    let customerDrafts = 0;
    customerSocket.on(socketEvents.draftUpdated, () => customerDrafts++);
    let agentDrafts = 0;
    agentSocket.on(socketEvents.draftUpdated, () => agentDrafts++);

    const presence = () => get(path + '/presence', customer).expect(200);
    await eventually(async () =>
      assert.equal((await presence()).body.online, true),
    );
    const secondAgentTab = await connect(agent);
    secondAgentTab.disconnect();
    await eventually(async () =>
      assert.equal((await presence()).body.online, true),
    );

    const getJobs = (sourceId) =>
      workerDb.query(
        'SELECT event_id FROM ai.draft_jobs WHERE source_message_id = $1',
        [sourceId],
      );
    const getOutbox = (id) =>
      apiDb.query(
        "SELECT * FROM support.outbox WHERE payload->'payload'->>'id' = $1",
        [id],
      );
    const firstEvent = socketEvent(customerSocket, socketEvents.messageCreated);
    const { body: first } = await post(path + '/messages', customer)
      .send({ clientMessageId: randomUUID(), text: 'First' })
      .expect(201);
    assert.deepEqual(await firstEvent, first);
    await eventually(async () =>
      assert.equal((await getJobs(first.id)).length, 1),
    );
    const [firstOutbox] = await getOutbox(first.id);
    assert.ok(firstOutbox.published_at);

    customerSocket.disconnect();
    let second;
    try {
      await docker('stop', redisContainer);
      await docker('stop', kafkaContainer);
      await eventually(async () =>
        assert.equal((await presence()).body.online, null),
      );
      const secondEvent = socketEvent(agentSocket, socketEvents.messageCreated);
      ({ body: second } = await post(path + '/messages', customer)
        .send({
          clientMessageId: randomUUID(),
          text: 'Second while Kafka and Redis were down',
        })
        .expect(201));
      assert.deepEqual(await secondEvent, second);
      const [pending] = await getOutbox(second.id);
      assert.equal(pending.published_at, null);
      assert.equal((await getJobs(second.id)).length, 0);

      const connectedAgain = socketEvent(customerSocket, 'connect');
      customerSocket.connect();
      await connectedAgain;
      assert.deepEqual(await subscribe(customerSocket), {
        ok: true,
        ticketId: ticket.id,
      });
      const missed = await get(
        path + '/messages?afterSeq=' + first.seq,
        customer,
      ).expect(200);
      assert.deepEqual(missed.body.items, [second]);
    } finally {
      await docker('start', kafkaContainer);
      await docker('start', redisContainer);
    }
    await eventually(async () => {
      assert.ok((await getOutbox(second.id))[0].published_at);
      assert.equal((await getJobs(second.id)).length, 1);
    });
    await eventually(async () =>
      assert.equal((await presence()).body.online, true),
    );

    await producer.connect();
    const produce = (topic, value) =>
      producer.send({
        topic,
        acks: -1,
        messages: [{ key: ticket.id, value: JSON.stringify(value) }],
      });
    await produce(kafkaTopics.messageCreated, firstOutbox.payload);
    const sentinel = {
      ...firstOutbox.payload,
      eventId: randomUUID(),
      payload: { ...firstOutbox.payload.payload, id: randomUUID() },
    };
    await produce(kafkaTopics.messageCreated, { malformed: true });
    await produce(kafkaTopics.messageCreated, sentinel);
    await eventually(async () => {
      assert.equal((await getJobs(sentinel.payload.id)).length, 1);
      assert.equal((await getJobs(first.id)).length, 1);
      assert.ok(
        (
          await workerDb.query(
            'SELECT 1 FROM ai.kafka_inbox WHERE rejection_reason IS NOT NULL',
          )
        ).length > 0,
      );
    });

    const draftEvent = (message, at, text) => ({
      eventId: randomUUID(),
      ticketId: ticket.id,
      version: 1,
      occurredAt: at,
      payload: {
        id: randomUUID(),
        sourceMessageId: message.id,
        text,
        createdAt: at,
      },
    });
    const now = Date.now();
    const fresh = draftEvent(
      second,
      new Date(now).toISOString(),
      'Fresh draft',
    );
    const [invalid] = await producer.send({
      topic: kafkaTopics.draftReady,
      acks: -1,
      messages: [{ key: ticket.id, value: '{' }],
    });
    await eventually(async () => {
      const rows = await apiDb.query(
        `SELECT rejection_reason FROM support.kafka_inbox
          WHERE topic = $1 AND partition = $2 AND "offset" = $3`,
        [invalid.topicName, invalid.partition, invalid.baseOffset],
      );
      assert.deepEqual(rows, [{ rejection_reason: 'Invalid JSON message' }]);
    });

    const draftReceived = socketEvent(agentSocket, socketEvents.draftUpdated);
    await produce(kafkaTopics.draftReady, fresh);
    const expectedDraft = {
      ...fresh.payload,
      ticketId: ticket.id,
      triggerSeq: second.seq,
    };
    assert.deepEqual(await draftReceived, expectedDraft);
    await get(path + '/draft', agent).expect(200, {
      draft: expectedDraft,
    });
    await get(path + '/draft', customer).expect(403);
    await produce(kafkaTopics.draftReady, fresh);
    const late = draftEvent(
      first,
      new Date(now + 1000).toISOString(),
      'Late draft for old message',
    );
    await produce(kafkaTopics.draftReady, late);
    await eventually(async () => {
      assert.equal(
        (
          await apiDb.query(
            'SELECT event_id FROM support.kafka_inbox WHERE event_id = $1',
            [late.eventId],
          )
        ).length,
        1,
      );
    });
    await get(path + '/draft', agent).expect(200, {
      draft: expectedDraft,
    });
    const copies = await apiDb.query(
      'SELECT event_id FROM support.kafka_inbox WHERE event_id = $1',
      [fresh.eventId],
    );
    assert.equal(copies.length, 1);
    assert.equal(agentDrafts, 1);
    assert.equal(customerDrafts, 0);
    assert.equal(outsiderMessages, 0);

    const expiresHash = createHash('sha256')
      .update(expiring.slice(4))
      .digest('hex');
    await apiDb.query(
      "UPDATE support.sessions SET expires_at = now() + interval '2 seconds' WHERE token_hash = $1",
      [expiresHash],
    );
    const expiringSocket = await connect(expiring);
    assert.equal(
      await socketEvent(expiringSocket, 'disconnect', 5000),
      'io server disconnect',
    );

    const revoked = socketEvent(customerSocket, 'disconnect');
    await post('/api/auth/logout', customer).expect(204);
    assert.equal(await revoked, 'io server disconnect');
    await get('/api/me', customer).expect(401);
  },
);
