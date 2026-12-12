<p align="center">
  <img src="apps/web/src/app/icon.svg" width="92" height="92" alt="" />
</p>

<h1 align="center">Support Desk AI</h1>

<p align="center">
  Клиент создаёт заявку и общается с оператором в реальном времени. AI-помощник ищет ответ в базе знаний и готовит <strong>черновик</strong>, который видит только оператор. Можно включить <strong>первую линию</strong> — тогда бот отвечает клиенту сам, а по запросу передаёт оператору диалог с резюме.
</p>

<p align="center">
  <a href="#локальный-запуск">Локальный запуск</a>
  &nbsp;·&nbsp;
  <a href="#как-проверить-работу">Проверка чата</a>
  &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Разработка и тесты</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Alexandroff1997/support-desk-ai/actions/workflows/ci.yml">CI</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/operator-dark.png">
  <img src="docs/screenshots/operator-light.png" alt="Support Desk AI — рабочее место оператора с диалогом о доставке заказа и черновиком ответа от ИИ">
</picture>

## Локальный запуск

> [!TIP]
> Деморежим `AI_MODE=fixture` работает **без внешних ключей** на встроенных правилах и статьях.

### 1. Подготовьте окружение

- [Node.js 26.13.0](.node-version), [pnpm 12.26.0](package.json), Docker с Compose, OpenSSL и Bash.
- Свободные порты 3000–3002, 5432, 6379 и 9092.

```bash
git clone https://github.com/Alexandroff1997/support-desk-ai.git
cd support-desk-ai
pnpm install --frozen-lockfile
```

В Bash из корня проекта создайте `.env` с общим токеном API и worker. Если файл уже есть, пропустите этот шаг.

```bash
(
  set -eC
  umask 077
  token=$(openssl rand -hex 32)
  sed "s/^ASSISTANT_API_TOKEN=.*/ASSISTANT_API_TOKEN=$token/" .env.example > .env
)
```

> [!IMPORTANT]
> В существующем `.env` проверьте `ASSISTANT_API_TOKEN` и [локальные адреса сервисов](.env.example). `db:bootstrap` меняет пароли ролей PostgreSQL. Для отдельных томов задайте уникальный `COMPOSE_PROJECT_NAME` в `.env` до запуска [Compose](infra/compose.dev.yaml).

### 2. Запустите инфраструктуру и загрузите демоданные

Задайте общий пароль демопользователей (1–128 символов). Повторный запуск [seed](apps/support-api/src/seed.ts) сохраняет прежние пароли.

```bash
pnpm infra:up
pnpm db:bootstrap
pnpm migrate
(
  read -rsp 'Demo password: ' DEMO_PASSWORD
  printf '\n'
  DEMO_PASSWORD="$DEMO_PASSWORD" NODE_ENV=development DEMO_SEED=1 pnpm seed
)
pnpm ai:index
```

### 3. Запустите каждый сервис в отдельном терминале

| Команда из корня | Сервис и его роль | Открыть |
| --- | --- | --- |
| `pnpm dev:api` | [Support API](apps/support-api/README.md) — заявки и чат на NestJS, Socket.IO, PostgreSQL и Redis | [Swagger](http://localhost:3001/api/docs) · [Готовность](http://localhost:3001/health/ready) |
| `pnpm dev:worker` | [Assistant Worker](apps/assistant-worker/README.md) — поиск по pgvector, черновики через Kafka, первая линия через HTTP | [Готовность](http://localhost:3002/health/ready) |
| `pnpm dev:web` | [Web](apps/web/README.md) — кабинеты клиента и оператора на Next.js и React | [Вход](http://localhost:3000/login) |

Оба адреса готовности проверяют PostgreSQL и должны вернуть `200` с `{"status":"ok"}`.

## Как проверить работу

[Войдите](http://localhost:3000/login) в двух профилях браузера с паролем из шага 2.

1. **Клиент** (`customer1@example.test`) создаёт заявку.
2. **Оператор** (`agent1@example.test`) берёт её из [очереди](http://localhost:3000/desk).
3. **Клиент** отправляет отдельное сообщение «Как оформить возврат товара?». Именно сообщение запускает подготовку черновика.
4. **Оператор** вставляет черновик в поле ответа, редактирует и отправляет. Клиент видит ответ без перезагрузки.

<details>
<summary><strong>Автоматическая первая линия и внешние модели</strong></summary>

По умолчанию бот выключен. Задайте `AI_FIRST_LINE_ENABLED=true` в `.env`, перезапустите API и создайте новую заявку «Доставка» с описанием «Сколько времени занимает доставка?». Подтвердите решение, чтобы закрыть заявку. В другой заявке вызовите оператора и проверьте историю и резюме в очереди.

Бот использует статьи с `customerVisible: true`. [Лимиты и сроки](apps/support-api/README.md#первая-линия) · [OpenAI, OpenRouter и база знаний](apps/assistant-worker/README.md#модели)

</details>

## Остановка и повторный запуск

- **Остановка** — <kbd>Ctrl</kbd>+<kbd>C</kbd> в трёх терминалах, затем `pnpm infra:down`. Данные сохранятся в томах.
- **Повторный запуск** — `pnpm infra:up`, затем команды из шага 3. После обновления кода перед шагом 3 выполните `pnpm migrate`.

**Диагностика** — `pnpm infra:compose ps` и `pnpm infra:compose logs --tail 50 postgres redis kafka`.

---

<p align="center">
  <a href="packages/contracts/README.md">Контракты API</a>
  &nbsp;·&nbsp;
  Postman <a href="postman/support-desk-rest.postman_collection.json">REST</a>, <a href="postman/support-desk-realtime.postman_collection.json">чат</a>, <a href="postman/support-desk-assistant.postman_collection.json">AI</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Alexandroff1997/support-desk-ai/issues">Сообщить об ошибке</a>
</p>
