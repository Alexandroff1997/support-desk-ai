# Support API

NestJS API для сессий, заявок и диалогов. Пакет `@support-desk/api` по умолчанию слушает порт `3001` (`API_PORT`, затем `PORT`). Для запуска из корня выполните `pnpm dev:api`.

## Структура

- `src/modules/conversation/` содержит общие операции диалога, хранилище сообщений и правила первой линии. Функции работают с переданным `EntityManager` в транзакции вызывающего сервиса. `auth/`, `tickets/`, `messages/`, `bot/`, `events/`, `internal/`, `realtime/` и `health/` — сценарные модули API.
- `src/platform/` содержит инфраструктуру PostgreSQL, Redis, HTTP-ошибки и OpenAPI. `src/config/` проверяет переменные окружения.
- `src/platform/db/migrations/` — миграции схемы `support`. `src/seed.ts` заполняет демонстрационные данные.
- Внутренние HTTP и Kafka/Socket.IO схемы задаются в [пакете contracts](../../packages/contracts/README.md).

Диалог клиента и оператора хранится в PostgreSQL. В ручной очереди API записывает сообщение и событие outbox в одной транзакции. Первая линия работает в API при включённом `AI_FIRST_LINE_ENABLED`. При передаче оператору последнее сообщение клиента публикуется для worker, который готовит черновик. Черновик доступен оператору и не отправляется клиенту автоматически.

## API и роли

OpenAPI UI доступен по `/api/docs`, JSON — `/api/docs-json`. Состояние доступно по адресам `/health/live` и `/health/ready`. В production Caddy закрывает документацию и внутренние маршруты.

Сессия выдаётся в cookie `sid`. Клиент видит и изменяет только свои заявки. Оператор видит очередь и доступные ему заявки. Маршруты первой линии и интеграции worker находятся под `/internal/assistant/*` и требуют `ASSISTANT_API_TOKEN`. Маршруты REST, роли и события Socket.IO описаны в [контрактах](../../packages/contracts/README.md).

PostgreSQL разделён между ролями `support_runtime` (работа приложения) и `support_migrator` (миграции). Их пароли задаются в локальном окружении. Не запускайте CLI с миграторскими полномочиями в runtime.

Создать пользователя вне демонстрационного seed можно CLI `src/provision-user.ts` после сборки. Он читает пароль из stdin, требует длину 12–128 символов и роль `agent` или `customer`. Повторный email отклоняется. Передайте заранее заданный пароль через stdin.

```sh
printf '%s' "$USER_PASSWORD" | pnpm --filter @support-desk/api exec node --env-file=../../.env dist/provision-user.js agent@example.test agent 'Support Agent'
```

Не помещайте пароль непосредственно в команду или историю shell.

## Команды

Выполняйте команды из корня. Для интеграций используйте отдельный стенд и переменные из [CI](../../.github/workflows/ci.yml). Сценарий `test:events` останавливает и запускает контейнеры Kafka и Redis.

```sh
pnpm --filter @support-desk/api run build
pnpm --filter @support-desk/api run typecheck
pnpm --filter @support-desk/api run lint
pnpm --filter @support-desk/api run test
pnpm --filter @support-desk/api run test:e2e
pnpm --filter @support-desk/api run test:integration
pnpm --filter @support-desk/api run test:events
pnpm --filter @support-desk/api run test:bot
pnpm --filter @support-desk/api run test:ai
```

`test` и `test:e2e` запускают Jest. Интеграционные сценарии используют Node test runner. `test:events` и `test:ai` также зависят от соседнего worker и инфраструктуры. Миграции и seed доступны как `pnpm --filter @support-desk/api run migrate` и `pnpm --filter @support-desk/api run seed`. Для локальной базы используйте корневые команды из [README](../../README.md).
