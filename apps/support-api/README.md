# Support API

API управляет сессиями, заявками и чатом. После [подготовки окружения](../../README.md#локальный-запуск) запустите `pnpm dev:api` из корня.

[Swagger](http://localhost:3001/api/docs) · [OpenAPI](http://localhost:3001/api/docs-json) · [Контракты](../../packages/contracts/README.md) · [Готовность БД](http://localhost:3001/health/ready)

При `403` проверьте роль, cookie `sid` и `Origin`. В `API_ALLOWED_ORIGINS` укажите адреса со схемой и портом через запятую, без конечного `/`.

## Обработка заявки

В ручной очереди API [сохраняет сообщение и запись outbox](src/modules/conversation) одной транзакцией. Через Kafka [worker](../assistant-worker/README.md) получает сообщение и возвращает черновик. API [отбрасывает устаревшие черновики](src/modules/events/draft-projection.repository.ts) и уведомляет подписанных операторов через [Socket.IO](../../packages/contracts/README.md#socketio).

## Первая линия

По умолчанию бот выключен. Задайте `AI_FIRST_LINE_ENABLED=true` в `.env` и перезапустите API. Бот получит описание новой заявки как первое сообщение.

| [Настройка](src/config/env.schema.ts) | Значение по умолчанию |
| --- | --- |
| `AI_BOT_DEBOUNCE_MS` | 1500 мс после сообщения клиента |
| `AI_BOT_TIMEOUT_MS` | 20 000 мс на ожидание worker и столько же на выполнение задания |
| `AI_BOT_MAX_CLARIFICATIONS` | 2 уточнения подряд |
| `AI_BOT_MAX_FAILED_SOLUTIONS` | 2 неудачных решения |
| `AI_BOT_MAX_REPLIES` | 6 ответов бота |

По просьбе клиента, при сбое или достижении лимита API передаёт диалог оператору. Если выключить бота и перезапустить API, активные диалоги вернутся в очередь.

## Создание пользователя

После миграций запустите [скрипт](src/provision-user.ts) в Bash из корня проекта. Укажите уникальный email, роль `agent` или `customer` и при желании имя. Введите пароль длиной 12–128 символов.

```bash
pnpm --filter @support-desk/api run build
(
  read -rsp 'Password: ' account_password
  printf '\n'
  printf '%s\n' "$account_password" | pnpm --filter @support-desk/api exec \
    node --env-file=../../.env dist/provision-user.js agent@example.test agent 'Support Agent'
)
```

## Проверки

Модульные и HTTP-тесты с подменой БД запускайте из корня.

```bash
pnpm --filter @support-desk/contracts run build
pnpm --filter @support-desk/api run test
pnpm --filter @support-desk/api run test:e2e
```

Интеграции запускайте **только на [одноразовом стенде](../../CONTRIBUTING.md#интеграционный-стенд)**. Команды и переменные окружения для каждого теста см. в [задании database](../../.github/workflows/ci.yml).

- `test:integration` проверяет REST, права и транзакции без Kafka.
- `test:events` проверяет Socket.IO и восстановление после остановки Kafka и Redis. Тест управляет контейнерами.
- `test:ai` проверяет worker, поиск и MCP. Для локального запуска оставьте `AI_EVAL_LIVE` незаданной.
- `test:bot` сам вызывает `claim` и `complete`, проверяет переходы состояний бота и истечение аренды.
