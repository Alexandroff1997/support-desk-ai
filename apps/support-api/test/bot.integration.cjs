const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { io } = require('socket.io-client');
const request = require('supertest');
const { DataSource } = require('typeorm');
const { socketEvents } = require('@support-desk/contracts');

const runtimeUrl = process.env.REST_TEST_DATABASE_URL;
const migratorUrl = process.env.REST_TEST_MIGRATION_URL;
assert.ok(
  runtimeUrl && migratorUrl,
  'Set the REST_TEST_* URLs for a disposable, migrated database',
);

const token =
  randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
const origin = 'http://localhost:3000';
Object.assign(process.env, {
  NODE_ENV: 'test',
  DEMO_SEED: '1',
  API_DATABASE_URL: runtimeUrl,
  API_ALLOWED_ORIGINS: origin,
  ASSISTANT_API_TOKEN: token,
  AI_FIRST_LINE_ENABLED: 'true',
  AI_BOT_TIMEOUT_MS: '2200',
  AI_BOT_DEBOUNCE_MS: '70',
  KAFKA_BROKERS: '',
});
delete process.env.REDIS_URL;

const { AppModule } = require('../dist/app.module');
const {
  createDataSourceOptions,
} = require('../dist/platform/db/data-source.options');
const { seedDemo } = require('../dist/seed');

async function eventually(check, timeout = 5_000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(50);
    }
  }
}

void test(
  'first-line support lifecycle, current leases and public access',
  { timeout: 45_000 },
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
    await app.listen(0, '127.0.0.1');
    await seedDemo();
    await db.query('DELETE FROM support.auth_login_limits');
    const http = request(app.getHttpServer());

    const post = (path, cookie) =>
      http
        .post(path)
        .set('Origin', origin)
        .set('Cookie', cookie ?? '');
    const get = (path, cookie) => http.get(path).set('Cookie', cookie);
    const internal = (action) =>
      http
        .post(`/internal/assistant/bot/${action}`)
        .set('Authorization', `Bearer ${token}`);
    const path = (id) => `/api/tickets/${id}`;
    async function login(account) {
      const result = await post('/api/auth/login')
        .send({
          email: `${account}@example.test`,
          password: process.env.DEMO_PASSWORD ?? 'SupportDeskDemo123!',
        })
        .expect(200);
      return result.headers['set-cookie'][0].split(';')[0];
    }
    const customer = await login('customer1');
    const outsider = await login('customer2');
    const agent = await login('agent1');
    const queue = async () =>
      (await get('/api/tickets/queue?limit=100', agent).expect(200)).body.items;
    const history = async (id) =>
      (await get(`${path(id)}/messages`, customer).expect(200)).body.items;
    const create = async (data) =>
      (await post('/api/tickets', customer).send(data).expect(201)).body;
    const message = (id, text) =>
      post(`${path(id)}/messages`, customer)
        .send({ clientMessageId: randomUUID(), text })
        .expect(201);
    const action = (id, input, cookie = customer) =>
      post(`${path(id)}/bot-action`, cookie).send(input);
    const claimOnce = async () =>
      (await internal('claim').expect(200)).body.job;
    const claim = (id) =>
      eventually(async () => {
        const job = await claimOnce();
        assert.ok(job, 'Expected a ready bot turn');
        assert.equal(job.context.ticketId, id);
        return job;
      });
    const complete = (job, decision) =>
      internal('complete')
        .send({
          ticketId: job.context.ticketId,
          leaseId: job.leaseId,
          decision,
        })
        .expect(204);
    const solution = {
      action: 'solution',
      text: 'Доставка занимает от двух до пяти рабочих дней.',
    };

    await http.post('/internal/assistant/bot/claim').expect(401);
    await internal('claim').set('Origin', origin).expect(400);

    await t.test(
      'replays immediate handoff without duplicating history or outbox',
      async () => {
        const input = {
          subject: 'Помощь',
          description: 'Позовите оператора',
          clientRequestId: randomUUID(),
        };
        const ticket = await create(input);
        const replay = await create(input);
        assert.equal(replay.id, ticket.id);
        for (const result of [ticket, replay]) {
          assert.equal(result.botState, 'waiting_agent');
          assert.ok(!('handoff' in result));
        }
        const items = await history(ticket.id);
        assert.deepEqual(items.map(({ authorRole }) => authorRole), [
          'customer',
          'system',
        ]);
        const rows = await db.query(
          'SELECT payload FROM support.outbox WHERE event_key = $1',
          [ticket.id],
        );
        assert.equal(rows.length, 1);
        assert.equal(rows[0].payload.payload.id, items[0].id);
        const view = await get(path(ticket.id), agent).expect(200);
        assert.equal(view.body.handoff.reason, 'requested');
      },
    );

    await t.test(
      'debounces messages, rejects stale generation and confirms exactly once',
      async () => {
        const data = {
          subject: 'Доставка',
          description: 'Когда привезут?',
          clientRequestId: randomUUID(),
        };
        const ticket = await create(data);
        assert.equal(ticket.botState, 'answering');
        assert.equal((await create(data)).id, ticket.id);
        assert.equal((await history(ticket.id)).length, 1);
        assert.ok(!(await queue()).some(({ id }) => id === ticket.id));
        await post(`${path(ticket.id)}/claim`, agent).expect(409);
        await action(ticket.id, { action: 'handoff' }, outsider).expect(404);
        await action(ticket.id, { action: 'handoff' }, agent).expect(403);

        const first = await claim(ticket.id);
        assert.equal(await claimOnce(), null);
        const additions = ['Уточняю детали', 'Везут в другой город'];
        for (const text of additions) await message(ticket.id, text);
        await complete(first, solution);
        assert.equal((await history(ticket.id)).length, 3);

        const current = await claim(ticket.id);
        assert.deepEqual(
          current.context.messages.map(({ text }) => text),
          [data.description, ...additions],
        );
        await complete(current, solution);
        await complete(current, solution);
        const proposed = (await history(ticket.id)).at(-1);
        assert.equal(proposed.authorRole, 'bot');
        assert.equal(proposed.botSolution, true);
        assert.match(proposed.text, /виртуальный помощник/);
        assert.match(proposed.text, /Подскажите, удалось решить ваш вопрос\?/);
        const confirm = { action: 'confirm', messageId: proposed.id };
        const results = await Promise.all([
          action(ticket.id, confirm).expect(200),
          action(ticket.id, confirm).expect(200),
        ]);
        for (const { body } of results) {
          assert.equal(body.botState, 'closed');
          assert.equal(body.status, 'closed');
          assert.equal(body.assigneeId, null);
        }
        assert.deepEqual(
          (await history(ticket.id)).map(({ authorRole }) => authorRole),
          ['customer', 'customer', 'customer', 'bot', 'customer', 'bot'],
        );
        await action(ticket.id, { ...confirm, action: 'continue' }).expect(409);
      },
    );

    await t.test(
      'invalidates old actions and hands off after two unsuccessful solutions',
      async () => {
        const ticket = await create({
          subject: 'Доставка',
          description: 'Когда заказ приедет?',
        });
        await complete(await claim(ticket.id), {
          ...solution,
          summary: 'Клиент уточняет срок доставки.',
        });
        const first = (await history(ticket.id)).at(-1);
        await action(ticket.id, {
          action: 'continue',
          messageId: first.id,
        }).expect(200);
        await action(ticket.id, {
          action: 'confirm',
          messageId: first.id,
        }).expect(409);
        await action(ticket.id, {
          action: 'handoff',
          messageId: first.id,
        }).expect(409);
        await complete(await claim(ticket.id), {
          action: 'solution',
          text: 'Проверьте срок в карточке заказа.',
        });
        await message(ticket.id, 'Не помогло');
        const customerView = (await get(path(ticket.id), customer).expect(200))
          .body;
        assert.equal(customerView.botState, 'waiting_agent');
        assert.equal(customerView.handoff, undefined);
        const agentView = (await get(path(ticket.id), agent).expect(200)).body;
        assert.equal(agentView.handoff.reason, 'solution_limit');
        assert.match(
          agentView.handoff.summary,
          /Клиент уточняет срок доставки/,
        );
        assert.match(agentView.handoff.summary, /Проверьте срок/);
        assert.ok((await queue()).some(({ id }) => id === ticket.id));
        const [copilot] = await db.query(
          'SELECT payload FROM support.outbox WHERE event_key = $1',
          [ticket.id],
        );
        assert.equal(copilot.payload.payload.text, 'Не помогло');
        const assigned = (
          await post(`${path(ticket.id)}/claim`, agent).expect(200)
        ).body;
        assert.equal(assigned.status, 'in_progress');
        assert.equal(assigned.botState, undefined);
        assert.equal(assigned.handoff.reason, 'solution_limit');
        await message(ticket.id, 'Буду ждать');
        assert.equal(await claimOnce(), null);
      },
    );

    await t.test(
      'publishes the agent queue event and cancels an active lease on immediate handoff',
      async () => {
        const socket = io(await app.getUrl(), {
          transports: ['websocket'],
          extraHeaders: { Origin: origin, Cookie: agent },
        });
        try {
          await new Promise((resolve, reject) => {
            socket.once('connect', resolve);
            socket.once('connect_error', reject);
          });
          const ticket = await create({
            subject: 'Возврат',
            description: 'Хочу вернуть товар',
          });
          const job = await claim(ticket.id);
          let queueChanges = 0;
          socket.on(socketEvents.ticketQueueChanged, () => {
            queueChanges += 1;
          });
          await message(ticket.id, 'Хочу поговорить со специалистом');
          await complete(job, solution);
          await eventually(() => assert.equal(queueChanges, 1));
          const items = await history(ticket.id);
          assert.deepEqual(
            items.map(({ authorRole }) => authorRole),
            ['customer', 'customer', 'system'],
          );
          assert.match(items.at(-1).text, /Передаю ваше обращение специалисту/);
          await action(ticket.id, { action: 'handoff' }).expect(200);
          assert.equal((await history(ticket.id)).length, 3);
        } finally {
          socket.disconnect();
        }
      },
    );

    await t.test(
      'recovers unavailable generation even if the worker never completes a claim',
      async () => {
        const ticket = await create({
          subject: 'Оплата',
          description: 'Не проходит оплата',
        });
        const job = await claim(ticket.id);
        await eventually(async () => {
          const response = await get(path(ticket.id), agent).expect(200);
          assert.equal(response.body.handoff?.reason, 'provider_error');
        });
        await complete(job, solution);
        assert.deepEqual(
          (await history(ticket.id)).map(({ authorRole }) => authorRole),
          ['customer', 'system'],
        );
      },
    );

    await t.test(
      'applies the clarification cap and accepts a provider failure immediately',
      async () => {
        const ticket = await create({
          subject: 'Помощь',
          description: 'Возникла ошибка',
        });
        const clarifications = [
          'Где возникла ошибка?',
          'Что отображается на экране?',
        ];
        for (const [index, text] of clarifications.entries()) {
          await complete(await claim(ticket.id), { action: 'clarify', text });
          assert.equal(
            (await get(path(ticket.id), customer).expect(200)).body.botState,
            'waiting_customer',
          );
          await message(ticket.id, `Дополнение ${index + 1}`);
        }
        await complete(await claim(ticket.id), {
          action: 'clarify',
          text: 'Как давно это происходит?',
        });
        const agentView = (await get(path(ticket.id), agent).expect(200)).body;
        assert.equal(agentView.handoff.reason, 'clarification_limit');
        assert.equal(
          (await history(ticket.id)).filter(
            ({ authorRole }) => authorRole === 'bot',
          ).length,
          2,
        );

        const failing = await create({
          subject: 'Оплата',
          description: 'Не проходит оплата',
        });
        await complete(await claim(failing.id), {
          action: 'handoff',
          reason: 'provider_error',
        });
        assert.equal(
          (await get(path(failing.id), agent).expect(200)).body.handoff.reason,
          'provider_error',
        );
      },
    );

    await t.test(
      'recognizes plain text feedback without closing on a thank you',
      async () => {
        const ticket = await create({
          subject: 'Доставка',
          description: 'Где посмотреть срок?',
        });
        await complete(await claim(ticket.id), solution);
        await message(ticket.id, 'Да, вопрос решён!');
        const resolved = (await get(path(ticket.id), customer).expect(200))
          .body;
        assert.equal(resolved.status, 'closed');

        const second = await create({
          subject: 'Доставка',
          description: 'Сколько ждать?',
        });
        await complete(await claim(second.id), solution);
        await message(second.id, 'Спасибо');
        const response = (await get(path(second.id), customer).expect(200))
          .body;
        assert.equal(response.status, 'open');
        assert.equal(response.botConfirmationMessageId, undefined);
        await action(second.id, { action: 'handoff' }).expect(200);
      },
    );
  },
);
