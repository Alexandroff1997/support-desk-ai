const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { kafkaMessageCreatedSchema } = require('@support-desk/contracts');
const request = require('supertest');
const { DataSource } = require('typeorm');

const runtimeUrl = process.env.REST_TEST_DATABASE_URL;
const migratorUrl = process.env.REST_TEST_MIGRATION_URL;
assert.ok(
  runtimeUrl && migratorUrl,
  'Set the REST_TEST_* URLs for a disposable, migrated database',
);

process.env.NODE_ENV = 'test';
process.env.DEMO_SEED = '1';
process.env.API_DATABASE_URL = runtimeUrl;
process.env.API_ALLOWED_ORIGINS = 'http://localhost:3000';
if (process.env.REST_TEST_REDIS_URL) {
  process.env.REDIS_URL = process.env.REST_TEST_REDIS_URL;
} else {
  delete process.env.REDIS_URL;
}

const { AppModule } = require('../dist/app.module');
const {
  createDataSourceOptions,
} = require('../dist/platform/db/data-source.options');
const { RedisService } = require('../dist/platform/redis/redis.service');
const { configureOpenApi } = require('../dist/platform/http/openapi');
const { seedDemo } = require('../dist/seed');

const origin = process.env.API_ALLOWED_ORIGINS;
const password = process.env.DEMO_PASSWORD ?? 'SupportDeskDemo123!';

void test(
  'REST workflow, access boundaries and atomic writes',
  { timeout: 60_000 },
  async (t) => {
    const db = await new DataSource(
      createDataSourceOptions(migratorUrl),
    ).initialize();
    t.after(() => db.destroy());
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    t.after(() => app.close());
    configureOpenApi(app);
    await app.listen(0, '127.0.0.1');
    const http = request(app.getHttpServer());

    const post = (path, cookie) => {
      const result = http.post(path).set('Origin', origin);
      return cookie ? result.set('Cookie', cookie) : result;
    };
    const get = (path, cookie) => http.get(path).set('Cookie', cookie);
    async function login(account, role) {
      const result = await post('/api/auth/login')
        .send({ email: account + '@example.test', password })
        .expect(200);
      assert.equal(result.body.user.role, role);
      assert.match(result.headers['set-cookie'][0], /^sid=[A-Za-z0-9_-]{43};/);
      assert.match(result.headers['set-cookie'][0], /HttpOnly/);
      assert.match(result.headers['set-cookie'][0], /SameSite=Lax/);
      return {
        cookie: result.headers['set-cookie'][0].split(';')[0],
        user: result.body.user,
      };
    }

    await seedDemo();
    const demoRows = () =>
      db.query(
        "SELECT id, email, role, password_hash FROM support.users WHERE email LIKE '%@example.test' ORDER BY email",
      );
    const before = await demoRows();
    await seedDemo();
    assert.deepEqual(await demoRows(), before);
    assert.equal(before.length, 4);
    assert.ok(
      before.every((row) => row.password_hash.startsWith('$argon2id$')),
    );

    const docs = await http.get('/api/docs-json').expect(200);
    assert.ok(docs.body.paths['/api/auth/login'].post);
    assert.ok(docs.body.paths['/api/tickets/{ticketId}/messages'].get);
    await http
      .post('/api/auth/login')
      .set('Origin', 'https://other.example')
      .expect(403);
    const bad = await post('/api/auth/login')
      .send({ email: 'customer1@example.test', password: 'Wrong password' })
      .expect(401);
    assert.equal(bad.body.code, 'INVALID_CREDENTIALS');
    await http.get('/api/me').expect(401);

    const customer = await login('customer1', 'customer');
    const otherCustomer = await login('customer2', 'customer');
    const agent1 = await login('agent1', 'agent');
    const agent2 = await login('agent2', 'agent');

    const [session] = await db.query(
      'SELECT token_hash FROM support.sessions WHERE user_id = $1',
      [customer.user.id],
    );
    assert.equal(
      session.token_hash,
      createHash('sha256').update(customer.cookie.slice(4)).digest('hex'),
    );
    await get('/api/me', customer.cookie).expect(200, { user: customer.user });

    const orderList = await get('/api/orders', customer.cookie).expect(200);
    const customerOrders = orderList.body.items;
    assert.deepEqual(
      customerOrders.map((order) => order.number).sort((a, b) => a - b),
      [1042, 1048],
    );
    assert.ok(customerOrders[0].createdAt >= customerOrders[1].createdAt);
    const otherOrderList = await get('/api/orders', otherCustomer.cookie).expect(
      200,
    );
    assert.deepEqual(
      otherOrderList.body.items.map((order) => order.number),
      [1051],
    );

    await t.test('a customer without orders gets an empty list', async () => {
      const account = 'no-orders-' + randomUUID();
      const [emptyCustomer] = await db.query(
        `INSERT INTO support.users (email, password_hash, role)
         SELECT $1, password_hash, role FROM support.users WHERE id = $2
         RETURNING id`,
        [account + '@example.test', customer.user.id],
      );
      try {
        const { cookie } = await login(account, 'customer');
        await get('/api/orders', cookie).expect(200, { items: [] });
      } finally {
        await db.query('DELETE FROM support.users WHERE id = $1', [
          emptyCustomer.id,
        ]);
      }
    });

    const demoOrders = () => db.query(
      `SELECT o.number, o.customer_id, u.email, o.status, o.created_at::text AS created_at
         FROM support.orders o JOIN support.users u ON u.id = o.customer_id
        WHERE o.number IN (1042, 1048, 1051) ORDER BY o.number`,
    );

    await t.test('repeating the demo seed preserves order timestamps and statuses', async () => {
      const initial = await demoOrders();
      assert.deepEqual(
        initial.map(({ number, email, status }) => [number, email, status]),
        [
          [1042, 'customer1@example.test', 'shipped'],
          [1048, 'customer1@example.test', 'processing'],
          [1051, 'customer2@example.test', 'delivered'],
        ],
      );
      await db.query(
        "UPDATE support.orders SET status = 'shipped' WHERE number = 1048",
      );
      try {
        await seedDemo();
        assert.deepEqual(
          await demoOrders(),
          initial.map((order) =>
            order.number === 1048 ? { ...order, status: 'shipped' } : order,
          ),
        );
      } finally {
        await db.query(
          "UPDATE support.orders SET status = 'processing' WHERE number = 1048",
        );
      }
    });

    await t.test('the demo seed rolls back when an order belongs to another customer', async () => {
      const orders = await demoOrders();
      const missing = orders.find((order) => order.number === 1048);
      assert.ok(missing);
      await db.transaction(async (manager) => {
        await manager.query('DELETE FROM support.orders WHERE number = 1048');
        await manager.query(
          'UPDATE support.orders SET customer_id = $1 WHERE number = 1051',
          [customer.user.id],
        );
      });
      try {
        const conflicted = await demoOrders();
        await assert.rejects(
          seedDemo(),
          /Demo order 1051 is not owned by the demo customer/,
        );
        assert.deepEqual(await demoOrders(), conflicted);
      } finally {
        await db.transaction(async (manager) => {
          await manager.query(
            'UPDATE support.orders SET customer_id = $1 WHERE number = 1051',
            [otherCustomer.user.id],
          );
          await manager.query(
            `INSERT INTO support.orders (number, customer_id, status, created_at)
             VALUES ($1, $2, $3, $4) ON CONFLICT (number) DO UPDATE
             SET customer_id = EXCLUDED.customer_id, status = EXCLUDED.status,
                 created_at = EXCLUDED.created_at`,
            [
              missing.number,
              missing.customer_id,
              missing.status,
              missing.created_at,
            ],
          );
        });
      }
    });

    const redis = app.get(RedisService).client;
    if (redis) {
      for (let i = 0; !redis.isReady && i < 100; ++i) await delay(20);
      assert.ok(redis.isReady);
    }
    const categoryResponse = await get(
      '/api/categories',
      customer.cookie,
    ).expect(200);
    const category = categoryResponse.body.items.find(
      (item) => item.name === 'Orders',
    );
    assert.ok(category);
    if (redis) {
      await db.query('UPDATE support.categories SET name = $2 WHERE id = $1', [
        category.id,
        'Orders fallback',
      ]);
      try {
        await get('/api/categories', customer.cookie).expect(
          200,
          categoryResponse.body,
        );
        redis.destroy();
        const fallback = await get('/api/categories', customer.cookie).expect(
          200,
        );
        assert.ok(
          fallback.body.items.some((item) => item.name === 'Orders fallback'),
        );
      } finally {
        await db.query(
          'UPDATE support.categories SET name = $2 WHERE id = $1',
          [category.id, category.name],
        );
      }
    }

    const ticketInput = {
      subject: 'Missing shipment',
      description: 'Please check delivery.',
      categoryId: category.id,
      orderNumber: 1042,
    };
    await http
      .post('/api/tickets')
      .set('Cookie', customer.cookie)
      .send(ticketInput)
      .expect(403);
    await post('/api/tickets', otherCustomer.cookie)
      .send(ticketInput)
      .expect(404);
    const created = await post('/api/tickets', customer.cookie)
      .send(ticketInput)
      .expect(201);
    const ticket = created.body;
    assert.equal(ticket.customerId, customer.user.id);
    assert.equal(ticket.orderNumber, 1042);
    assert.equal(ticket.status, 'open');
    const path = '/api/tickets/' + ticket.id;
    await get(path, otherCustomer.cookie).expect(404);
    await get('/api/tickets/queue', customer.cookie).expect(403);
    const queue = await get('/api/tickets/queue', agent1.cookie).expect(200);
    assert.ok(queue.body.items.some((item) => item.id === ticket.id));

    const claims = await Promise.all(
      [agent1, agent2].map((agent) => post(path + '/claim', agent.cookie)),
    );
    assert.deepEqual(
      claims.map((response) => response.status).sort((a, b) => a - b),
      [200, 409],
    );
    const winner = claims[0].status === 200 ? agent1 : agent2;
    const otherAgent = winner === agent1 ? agent2 : agent1;
    assert.equal(
      claims.find((response) => response.status === 200).body.assigneeId,
      winner.user.id,
    );
    const assigned = await get('/api/tickets/mine', winner.cookie).expect(200);
    assert.ok(assigned.body.items.some((item) => item.id === ticket.id));
    await post(path + '/close', otherAgent.cookie).expect(403);
    await post(path + '/close', customer.cookie).expect(403);

    const pageIds = [ticket.id];
    for (let i = 0; i < 2; i++) {
      const response = await post('/api/tickets', customer.cookie)
        .send({
          subject: 'Pagination fixture',
          description: 'Same creation time',
        })
        .expect(201);
      pageIds.push(response.body.id);
    }
    await db.query(
      "UPDATE support.tickets SET created_at = '2026-12-08T00:00:00.123456Z' WHERE id = ANY($1::uuid[])",
      [pageIds],
    );
    const seen = [];
    let cursor = null;
    do {
      const page = await get('/api/tickets/mine', customer.cookie)
        .query({ limit: 1, ...(cursor ? { cursor } : {}) })
        .expect(200);
      seen.push(...page.body.items.map((item) => item.id));
      cursor = page.body.nextCursor;
    } while (cursor && seen.length <= pageIds.length);
    assert.deepEqual(
      seen,
      [...pageIds].sort((a, b) => b.localeCompare(a)),
    );

    const chat = path + '/messages';
    await get(chat, otherCustomer.cookie).expect(404);
    await post(chat, otherAgent.cookie)
      .send({ clientMessageId: randomUUID(), text: 'Denied' })
      .expect(403);
    const messageInputs = Array.from({ length: 6 }, (_, index) => ({
      clientMessageId: randomUUID(),
      text: 'Message ' + index,
    }));
    const [duplicate, ...results] = await Promise.all([
      post(chat, customer.cookie).send(messageInputs[0]).expect(201),
      ...messageInputs.map((input, index) =>
        post(chat, index % 2 ? winner.cookie : customer.cookie)
          .send(input)
          .expect(201),
      ),
    ]);
    assert.deepEqual(duplicate.body, results[0].body);
    assert.deepEqual(
      results.map((response) => response.body.seq).sort((a, b) => a - b),
      [1, 2, 3, 4, 5, 6],
    );
    await post(chat, customer.cookie)
      .send(messageInputs[0])
      .expect(201, results[0].body);
    await post(chat, customer.cookie)
      .send({ ...messageInputs[0], text: 'Changed' })
      .expect(409);
    const events = await db.query(
      'SELECT topic,event_key,payload FROM support.outbox WHERE event_key = $1',
      [ticket.id],
    );
    assert.equal(events.length, 6);
    assert.ok(
      events.every(
        (ev) =>
          ev.topic === 'support.message.created.v1' &&
          kafkaMessageCreatedSchema.safeParse(ev.payload).success,
      ),
    );

    await db.query(
      "ALTER TABLE support.outbox ADD CONSTRAINT rest_test_outbox_failure CHECK (payload->'payload'->>'text' <> 'rollback probe')",
    );
    try {
      await post(chat, winner.cookie)
        .send({ clientMessageId: randomUUID(), text: 'rollback probe' })
        .expect(500, {
          code: 'INTERNAL_ERROR',
          message: 'Internal server error',
        });
    } finally {
      await db.query(
        'ALTER TABLE support.outbox DROP CONSTRAINT rest_test_outbox_failure',
      );
    }
    const [counter] = await db.query(
      'SELECT last_message_seq FROM support.tickets WHERE id = $1',
      [ticket.id],
    );
    const [messages] = await db.query(
      'SELECT count(*)::integer AS count FROM support.messages WHERE ticket_id = $1',
      [ticket.id],
    );
    assert.equal(counter.last_message_seq, 6);
    assert.equal(messages.count, 6);

    const next = await post(chat, winner.cookie)
      .send({ clientMessageId: randomUUID(), text: 'After rollback' })
      .expect(201);
    assert.equal(next.body.seq, 7);
    const latest = await get(chat, customer.cookie)
      .query({ limit: 2 })
      .expect(200);
    assert.deepEqual(
      latest.body.items.map((item) => item.seq),
      [6, 7],
    );
    assert.equal(latest.body.previousSeq, 6);
    assert.equal(latest.body.nextSeq, null);
    const older = await get(chat, winner.cookie)
      .query({ beforeSeq: 6, limit: 2 })
      .expect(200);
    assert.deepEqual(
      older.body.items.map((item) => item.seq),
      [4, 5],
    );
    const newer = await get(chat, winner.cookie)
      .query({ afterSeq: 5, limit: 2 })
      .expect(200);
    assert.deepEqual(newer.body, latest.body);
    await get(chat, winner.cookie)
      .query({ beforeSeq: 1, afterSeq: 0 })
      .expect(400);

    const resolutionTicket = await post('/api/tickets', customer.cookie)
      .send({ ...ticketInput, subject: 'Resolution workflow' })
      .expect(201);
    const resolutionPath = '/api/tickets/' + resolutionTicket.body.id;
    await post(resolutionPath + '/claim', winner.cookie).expect(200);
    const resolution = resolutionPath + '/resolution';
    const setResolution = (actor, action) => post(resolution, actor.cookie).send({ action });
    await setResolution(customer, 'confirm').expect(409);
    await setResolution(customer, 'answer').expect(403);
    await setResolution(otherAgent, 'answer').expect(403);
    await setResolution(winner, 'confirm').expect(403);
    await setResolution(winner, 'invalid').expect(400);
    const answered = await setResolution(winner, 'answer').expect(200);
    assert.equal(answered.body.status, 'resolved');
    assert.deepEqual((await setResolution(winner, 'answer').expect(200)).body, answered.body);
    await setResolution(otherCustomer, 'confirm').expect(404);
    const continued = await setResolution(customer, 'continue').expect(200);
    assert.equal(continued.body.status, 'in_progress');
    assert.equal(continued.body.assigneeId, winner.user.id);
    await setResolution(winner, 'answer').expect(200);
    const confirmed = await setResolution(customer, 'confirm').expect(200);
    assert.equal(confirmed.body.status, 'closed');
    await setResolution(customer, 'continue').expect(409);

    const timedTicket = await post('/api/tickets', customer.cookie)
      .send({ ...ticketInput, subject: 'Automatic resolution' })
      .expect(201);
    const timedId = timedTicket.body.id;
    const timedPath = '/api/tickets/' + timedId;
    await post(timedPath + '/claim', winner.cookie).expect(200);
    await post(timedPath + '/resolution', winner.cookie)
      .send({ action: 'answer' })
      .expect(200);
    const getDeadline = async () => (await db.query(
      `SELECT resolution_due_at AS due_at,
              EXTRACT(EPOCH FROM (resolution_due_at - updated_at))::int AS seconds
         FROM support.tickets WHERE id = $1`,
      [timedId],
    ))[0];
    const deadline = await getDeadline();
    assert.equal(deadline.seconds, 120);
    await post(timedPath + '/resolution', winner.cookie)
      .send({ action: 'answer' })
      .expect(200);
    assert.deepEqual(await getDeadline(), deadline);
    assert.equal((await get(timedPath, customer.cookie).expect(200)).body.status, 'resolved');
    await db.query(
      `UPDATE support.tickets SET resolution_due_at = now() - interval '1 second'
        WHERE id = $1`,
      [timedId],
    );
    await post(timedPath + '/resolution', customer.cookie)
      .send({ action: 'continue' })
      .expect(409);
    let status;
    const waitUntil = Date.now() + 10_000;
    do {
      status = (await get(timedPath, customer.cookie).expect(200)).body.status;
      if (status === 'closed') break;
      await delay(150);
    } while (Date.now() < waitUntil);
    assert.equal(status, 'closed');
    assert.equal((await getDeadline()).due_at, null);

    const [closed, closedAgain] = await Promise.all([
      post(path + '/close', winner.cookie).expect(200),
      post(path + '/close', winner.cookie).expect(200),
    ]);
    assert.deepEqual(closed.body, closedAgain.body);
    assert.equal(closed.body.status, 'closed');
    await post(chat, customer.cookie)
      .send({ clientMessageId: randomUUID(), text: 'Too late' })
      .expect(409);
    await get(chat, customer.cookie).expect(200);

    const clientRequestId = randomUUID();
    const repeatedCreate = {
      ...ticketInput,
      subject: 'Idempotent shipment request',
      clientRequestId,
    };
    const [firstCreate, replayCreate] = await Promise.all(
      [0, 1].map(() =>
        post('/api/tickets', customer.cookie).send(repeatedCreate),
      ),
    );
    assert.equal(firstCreate.status, 201);
    assert.equal(replayCreate.status, 201);
    assert.equal(replayCreate.body.id, firstCreate.body.id);
    await post('/api/tickets', customer.cookie)
      .send({ ...repeatedCreate, description: 'Changed payload' })
      .expect(409);
    const replayedMine = await get('/api/tickets/mine', customer.cookie)
      .query({ limit: 100 })
      .expect(200);
    assert.equal(
      replayedMine.body.items.filter((item) => item.id === firstCreate.body.id)
        .length,
      1,
    );

    await db.query(
      'UPDATE support.sessions SET expires_at = now() WHERE user_id = $1',
      [otherCustomer.user.id],
    );
    await get('/api/me', otherCustomer.cookie).expect(401);
    const logout = await post('/api/auth/logout', customer.cookie).expect(204);
    assert.match(logout.headers['set-cookie'][0], /^sid=;/);
    await get('/api/me', customer.cookie).expect(401);

    let limited = false;
    for (let i = 0; i < 25 && !limited; i++) {
      const response = await post('/api/auth/login').send({
        email: 'rate-limit-' + i + '@example.test',
        password: 'Wrong password',
      });
      assert.ok([401, 429].includes(response.status));
      limited =
        response.status === 429 && response.body.code === 'RATE_LIMITED';
    }
    assert.ok(limited);
  },
);
