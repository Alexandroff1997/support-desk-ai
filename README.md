# Support Desk AI

Клиент создаёт заявку, переписывается с поддержкой и подтверждает решение. Оператор берёт заявку из очереди, видит историю и может отредактировать предложенный ответ. Помощник работает в двух сценариях. Первая линия отвечает клиенту самостоятельно, а черновик видит только оператор. Отправку черновика подтверждает оператор.

| Каталог | Пакет | Назначение |
| --- | --- | --- |
| [apps/web](apps/web/README.md) | `@support-desk/web` | Личный кабинет клиента и рабочее место оператора |
| [apps/support-api](apps/support-api/README.md) | `@support-desk/api` | HTTP, Socket.IO, сессии, заявки и схема PostgreSQL `support` |
| [apps/assistant-worker](apps/assistant-worker/README.md) | `@support-desk/worker` | Первая линия, черновики, поиск и схема `ai` |
| [packages/contracts](packages/contracts/README.md) | `@support-desk/contracts` | Общие схемы и типы HTTP, Kafka и Socket.IO |

В ручной очереди API сохраняет сообщение клиента и запись `support.outbox` в одной транзакции. Через Kafka событие поступает в inbox worker. Worker создаёт задание, ищет статьи и сохраняет черновик вместе с событием в AI outbox. API получает это событие через Kafka, обновляет `support.ticket_drafts` и после коммита уведомляет оператора по Socket.IO.

При включённой первой линии worker забирает задания и возвращает решения по внутреннему HTTP API. Если требуется оператор, последнее сообщение клиента запускает подготовку черновика.

## Локальный запуск с нуля

Нужны Node.js `26.13.0`, pnpm `12.26.0`, Docker с Compose и OpenSSL. Выполняйте команды в Bash из корня свежей копии. Используйте отдельную локальную БД и свободные порты 5432, 6379, 9092 и 3000–3002. Для нового стенда задайте уникальное имя проекта Compose и сохраните его до остановки.

```bash
export COMPOSE_PROJECT_NAME="support-desk-$(openssl rand -hex 6)"
pnpm install --frozen-lockfile
```

Создайте файл только при отсутствии `.env`. Команда подставит один случайный токен для API и worker. Если файл уже существует, остановитесь и проверьте адреса БД и сервисов, прежде чем применять миграции. Режим `AI_MODE=fixture` из шаблона использует локальные демоданные.

```bash
(
  set -euC
  umask 077
  token=$(openssl rand -hex 32)
  sed "s/^ASSISTANT_API_TOKEN=.*/ASSISTANT_API_TOKEN=$token/" .env.example > .env
)
```

Поднимите PostgreSQL, Redis и Kafka, создайте роли и примените миграции. Для новых демоаккаунтов задайте свой `DEMO_PASSWORD` длиной 1–128 символов. Повторный запуск seed сохраняет пароли существующих пользователей.

```bash
pnpm infra:up
pnpm db:bootstrap
pnpm migrate
read -r -s -p 'Demo password: ' DEMO_PASSWORD
echo
DEMO_PASSWORD="$DEMO_PASSWORD" NODE_ENV=development DEMO_SEED=1 pnpm seed
unset DEMO_PASSWORD
pnpm ai:index
```

Откройте три терминала в корне проекта. Запустите в каждом по одной команде.

| Команда | Адрес | Проверка |
| --- | --- | --- |
| `pnpm dev:api` | http://localhost:3001 | [live](http://localhost:3001/health/live) и [ready](http://localhost:3001/health/ready) |
| `pnpm dev:worker` | http://localhost:3002 | [live](http://localhost:3002/health/live) и [ready](http://localhost:3002/health/ready) |
| `pnpm dev:web` | http://localhost:3000 | [Вход](http://localhost:3000/login) |

Дождитесь HTTP 200 на обоих адресах готовности. Войдите в разных профилях браузера как клиент (`customer1@example.test` или `customer2@example.test`) и оператор (`agent1@example.test` или `agent2@example.test`). Используйте пароль, заданный при [создании аккаунтов](apps/support-api/src/seed.ts).

Остановите приложения через Ctrl+C. В исходном терминале с тем же `COMPOSE_PROJECT_NAME` выполните `pnpm infra:down`. Данные останутся в томах. При следующем запуске используйте прежнее имя проекта.

## Разработка и диагностика

- [Ветки и коммиты](CONTRIBUTING.md) и [развёртывание и откат](PRODUCTION.md).
- Коллекции Postman для [REST](postman/support-desk-rest.postman_collection.json), [realtime](postman/support-desk-realtime.postman_collection.json) и [помощника](postman/support-desk-assistant.postman_collection.json).
- В [infra](infra) находятся Compose, конфигурация Caddy, подготовка PostgreSQL и Kafka. Порядок проверок определён в [CI](.github/workflows/ci.yml). Интеграционные тесты изменяют данные и останавливают контейнеры, поэтому запускайте их только на одноразовом стенде.

## Автоматическая первая линия

При включённой первой линии новое обращение начинает вести виртуальный помощник.
Он задаёт уточнения или предлагает решение из базы знаний и просит подтвердить
результат. Подтверждение закрывает обращение без назначения оператора. Клиент
может вызвать оператора кнопкой или сообщением в любой момент. После передачи
оператор видит причину, резюме и предложенные решения. Переписка остаётся в
обращении, а AI Draft подготавливается по существующему сценарию.

Для локальной проверки примени миграции командой `pnpm migrate`, укажи в
корневом `.env` общий `ASSISTANT_API_TOKEN` и установи `AI_FIRST_LINE_ENABLED=true`.
В режиме `AI_MODE=fixture` выполни `pnpm ai:index`, затем запусти API, worker
и web. Для проверки с OpenRouter используй настройки ниже и переиндексируй базу.
Для автоматических ответов используются только статьи с `customerVisible: true`.
Укажи этот признак у утверждённых текстов для клиента перед индексацией.
Встроенные демо-статьи режима `fixture` уже доступны боту.

| Настройка API | По умолчанию | Назначение |
| --- | --- | --- |
| `AI_FIRST_LINE_ENABLED` | `false` | Запуск бота для новых обращений |
| `AI_BOT_MAX_CLARIFICATIONS` | 2 | Максимум последовательных уточнений |
| `AI_BOT_MAX_FAILED_SOLUTIONS` | 2 | Максимум отклонённых решений |
| `AI_BOT_MAX_REPLIES` | 6 | Максимум содержательных ответов |
| `AI_BOT_TIMEOUT_MS` | 20000 | Срок генерации после выдачи задания и срок ожидания свободного воркера после debounce |
| `AI_BOT_DEBOUNCE_MS` | 1500 | Окно объединения последовательных сообщений клиента |

API хранит состояние, сроки и счётчики в PostgreSQL. Воркер получает задание
через защищённый внутренний HTTP API и использует общую инфраструктуру модели,
поиска и проверки статуса заказа. Истечение срока или недоступность воркера
переводит обращение в очередь. Результат генерации применяется под блокировкой
обращения, пока выданное задание действительно. Причины передачи и закрытие
ботом доступны для анализа по состояниям и счётчикам в БД и структурированным
событиям `bot_handoff` и `bot_resolved` в логах API.

Для интеграционной проверки на отдельной мигрированной БД укажи
`REST_TEST_DATABASE_URL` и `REST_TEST_MIGRATION_URL`, затем выполни
`pnpm --filter @support-desk/api run test:bot`.

## OpenRouter при локальном запуске

Укажите в корневом `.env` следующие настройки.

```dotenv
AI_MODE=openrouter
OPENROUTER_API_KEY=your_openrouter_key
AI_OPENROUTER_MODEL=meta/muse-ember-1.1:free
AI_OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free
```

Для бесплатного запуска укажите обе модели с суффиксом `:free`. Если опустить эти
настройки, воркер использует платные `openai/gpt-4.1-mini` и
`openai/text-embedding-3-small`. Для другой модели черновиков нужна поддержка
вызова инструментов и ответов по JSON Schema, а модель эмбеддингов должна
возвращать вектор из 256 чисел. После смены модели эмбеддингов переиндексируйте базу знаний.

Остановите воркер, повторно проиндексируйте базу знаний и запустите воркер с новой конфигурацией.

```bash
pnpm ai:index
pnpm dev:worker
```
