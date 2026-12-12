# Support API

NestJS API управляет сессиями, заявками и чатом. История хранится в PostgreSQL (схема `support`), кеш категорий и присутствие операторов — в Redis.

После [подготовки окружения](../../README.md#локальный-запуск) выполните `pnpm dev:api` из корня. Порт — `API_PORT` → `PORT` → `3001`.

[Swagger](http://localhost:3001/api/docs) · [OpenAPI](http://localhost:3001/api/docs-json) · [Контракты](../../packages/contracts/README.md) · [Процесс](http://localhost:3001/health/live) · [PostgreSQL](http://localhost:3001/health/ready)

При `403` проверьте роль, cookie `sid` и `Origin`. В `API_ALLOWED_ORIGINS` перечислите адреса со схемой и портом через запятую, без конечного `/`. В production `sid` имеет атрибут `Secure`, а Caddy закрывает документацию и `/internal/*`. `API_TRUST_PROXY=true` включает доверие к одному прокси.

## Обработка заявки

1. [Модули](src/modules) `auth` и `tickets` проверяют сессию и доступ к заявке. Историю выдаёт `messages`.
2. В ручной очереди [conversation](src/modules/conversation) сохраняет сообщение и запись outbox в одной транзакции. `events` публикует событие в Kafka.
3. [Worker](../assistant-worker/README.md) возвращает черновик через Kafka. [Обработчик](src/modules/events/draft-projection.repository.ts) отбрасывает устаревшие ответы. После коммита `realtime` уведомляет подписанных операторов.

## Первая линия

При `AI_FIRST_LINE_ENABLED=true` бот получает описание новой заявки как первое сообщение. Worker запрашивает задание через `/internal/assistant/bot/claim` и возвращает решение через `complete`. Ответ `204` возможен и при истёкшей аренде — тогда API игнорирует решение.

| Параметр из [конфигурации](src/config/env.schema.ts) | По умолчанию | Назначение |
| --- | --- | --- |
| `AI_FIRST_LINE_ENABLED` | `false` | Включает бота для новых заявок |
| `AI_BOT_DEBOUNCE_MS` | 1500 | Пауза после сообщения клиента, мс |
| `AI_BOT_TIMEOUT_MS` | 20000 | Срок ожидания worker и срок аренды после получения задания, мс |
| `AI_BOT_MAX_CLARIFICATIONS` | 2 | Лимит последовательных уточнений |
| `AI_BOT_MAX_FAILED_SOLUTIONS` | 2 | Лимит неудачных решений |
| `AI_BOT_MAX_REPLIES` | 6 | Общий лимит ответов бота |

По запросу клиента, при сбое или достижении лимита API передаёт диалог оператору и запрашивает черновик по последнему сообщению клиента. В логах ищите `bot_handoff` и `bot_resolved`. Отключение флага с перезапуском API возвращает активные диалоги в очередь.

## Создание пользователя

Для демо используйте [seed](../../README.md#локальный-запуск). После миграций добавьте локального пользователя из корня проекта в Bash.

```bash
pnpm --filter @support-desk/api run build
(
  read -rsp 'Password: ' account_password
  printf '\n'
  printf '%s\n' "$account_password" | pnpm --filter @support-desk/api exec \
    node --env-file=../../.env dist/provision-user.js agent@example.test agent 'Support Agent'
)
```

[CLI](src/provision-user.ts) принимает уникальный email, роль `agent` или `customer` и необязательное отображаемое имя. Пароль длиной 12–128 символов передаётся через stdin.

## Проверки

```bash
pnpm --filter @support-desk/contracts run build
pnpm --filter @support-desk/api run test
pnpm --filter @support-desk/api run test:e2e
```

Jest проверяет модули и HTTP с подменой БД. Интеграции запускайте **только на [одноразовом стенде](../../CONTRIBUTING.md#интеграционный-стенд)** после `pnpm -r run build`. Команда — `pnpm --filter @support-desk/api run <script>`.

| Скрипт | Что проверяет |
| --- | --- |
| `test:integration` | REST, сессии, права и транзакции при отключённой Kafka |
| `test:events` | Socket.IO, публикацию и восстановление после остановки Kafka и Redis. Тест управляет контейнерами |
| `test:ai` | Worker, задания, поиск по статьям и MCP. Оставьте `AI_EVAL_LIVE` незаданной для запуска без внешней модели |
| `test:bot` | Переходы состояний первой линии и истечение аренды. Тест сам вызывает `claim` и `complete` |

Для `test:bot` после миграций экспортируйте адреса тестовой БД в Bash. Оболочка не читает `.env` автоматически.

```bash
REST_TEST_DATABASE_URL="${API_DATABASE_URL:?Set test API_DATABASE_URL}" \
REST_TEST_MIGRATION_URL="${API_MIGRATION_DATABASE_URL:?Set test API_MIGRATION_DATABASE_URL}" \
  pnpm --filter @support-desk/api run test:bot
```
