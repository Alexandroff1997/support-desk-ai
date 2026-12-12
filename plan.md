# Пошаговый план реорганизации Support Desk AI

> Инструкция для ИИ-исполнителя. Выполняй этапы по порядку, отмечай `[x]` только после проверки. Если доступен `superpowers:executing-plans`, используй его для последовательного выполнения. Этот документ описывает будущую работу. На момент его создания код и тесты не изменены.

**Цель** — упростить поиск и перенос кода, убрать встречные зависимости между функциональными каталогами и сохранить наблюдаемое поведение всех трёх приложений.

**Архитектура** — оставить pnpm-монорепозиторий с тремя независимо собираемыми приложениями и одним общим пакетом контрактов. Внутри приложений группировать файлы по сценарию использования. Точки запуска, транспортные протоколы и границы владения данными сохранять.

**Стек** — Node.js `26.13.0`, pnpm `12.26.0`, TypeScript, NestJS, Next.js App Router, React, Zod, TypeORM, PostgreSQL с pgvector, Redis, Kafka и Socket.IO.

**Основание** — запрос на реорганизацию без потери функциональности, [README](README.md), [публичные контракты](packages/contracts/README.md), [развёртывание](PRODUCTION.md), [CI](.github/workflows/ci.yml) и существующие тесты. При расхождении документации с реализацией зафиксируй текущее поведение тестом. Изменение поведения вынеси в отдельную задачу.

## 1. Что сейчас находится в репозитории

Снимок `0c802bb` до добавления плана. В Git 273 файла. В пределах `src` найдено 146 файлов TypeScript и TSX без спецификаций, из них 56 в API, 29 в worker, 60 в web и один в contracts. В графе статических относительных импортов этих файлов циклов не обнаружено. При объединении файлов по папкам видны встречные зависимости. Это разные уровни анализа.

| Область | Файлов | Наблюдение и решение |
| --- | ---: | --- |
| Корень | 12 | `pnpm-workspace.yaml` охватывает `apps/*` и `packages/*`. Имена каталогов отличаются от имён пакетов. Сохранить корневые команды, lockfile, версии, шаблон окружения, правила Git, Docker и commitlint. Дать карту проекта в README. |
| `apps/support-api` → `@support-desk/api` | 77 | Восемь функциональных модулей. Общие операции с диалогом разбросаны по `messages`, `bot`, `internal`. В `tickets.service.ts` смешаны представление данных, запросы и переходы состояний. В `events.service.ts` совмещены Kafka и проекция черновика. |
| `apps/assistant-worker` → `@support-desk/worker` | 51 | Из 20 файлов в `src/modules` 18 лежат непосредственно в `assistant-worker/`, включая шесть спецификаций. Один `assistant-model.ts` на 858 строк содержит интерфейсы, правила проверки, fixture и клиент провайдеров. Разделить по ролям. |
| `apps/web` → `@support-desk/web` | 113 | Уже есть `app`, `widgets`, `features`, `entities`, `shared`. Хук черновика связывает две сущности, тема зависит от снега, два виджета используют один список. Перенести только файлы с неясным владельцем. |
| `packages/contracts` → `@support-desk/contracts` | 6 | В `src/index.ts` на 397 строк размещены схемы HTTP, внутреннего API, Kafka и Socket.IO. Сохранить единственный внешний вход, разделить определения внутри пакета. |
| `infra` и `.github/workflows` | 9 + 2 | Compose, Caddy, SQL, Kafka, smoke и deploy связаны относительными путями. Два workflow разделяют проверку, публикацию и доставку. Оставить эти пути стабильными. |
| `postman` | 3 | Коллекции REST, realtime и assistant содержат 42, 33 и 20 запросов соответственно. Сохранить пути и добавить ссылки для ручной диагностики. |

**Документация.** Корневой README начинается с первой линии и OpenRouter. В нём нет полного запуска с нуля. Оба README NestJS идентичны и описывают стартовый шаблон. У web нет локальной инструкции. README контрактов уже описывает API, роли, события и повторы. `PRODUCTION.md` ссылается на якорь первой линии и содержит пример с фиксированной веткой. `CONTRIBUTING.md` отвечает за ветки и коммиты. Сохрани это распределение ответственности.

**Связи, которые легко пропустить.**

- Браузер обращается к Next.js через `src/app/api/[...path]/route.ts` с ограниченным списком путей. SSR использует `shared/api/server-client.ts`. Проксирование Socket.IO задаёт `next.config.ts` при сборке. В production Caddy ведёт `/api/*`, `/health/*` и сокеты непосредственно в API и закрывает внутренние пути и Swagger. Не выравнивай эти маршруты автоматически.
- Ручная очередь проходит через сообщение и `support.outbox` в одной транзакции, Kafka, inbox и задания в `ai`, затем AI outbox, Kafka и `support.ticket_drafts`. Обновления Socket.IO отправляются после фиксации данных. Первая линия получает и завершает задания по внутреннему HTTP. При передаче оператору последнее сообщение клиента запускает подготовку черновика.
- `apps/support-api/test/*.integration.cjs` загружают собранный код. Два сценария обращаются ещё и в соседний worker. В `assistant.integration.cjs` путь запуска дочернего процесса зависит от рабочего каталога. Компилятор TypeScript эти строки не проверяет.
- В обоих NestJS-приложениях совпадают настройки Jest, Nest CLI, TypeScript, Oxlint, Prettier и Git. Dockerfile каждого копирует только своё приложение, contracts и корневые манифесты. Сохрани автономные конфигурации. Общий пакет настроек ради этих совпадений потребует менять контексты сборки. Аналогично оставь раздельными `PgService`, настройки схем и обработчики готовности.
- У файлов миграций и CLI нет обычных импортирующих модулей. TypeORM ищет соседние `migrations/*.js`, а скрипты, контейнеры и тесты запускают CLI по именам. Файлы Next.js в `app` также обнаруживаются по соглашению о путях.

### Целевая структура изменяемых участков

Дерево показывает результат этапов 4–8. Каталоги и файлы, для которых нет указаний о переносе, остаются на своих местах.

```text
packages/contracts/src/
  index.ts  primitives.ts  errors.ts  session.ts  tickets.ts
  messages.ts  drafts.ts  assistant.ts  kafka.ts  socket.ts
apps/support-api/src/modules/
  conversation/     assistant-context.ts  bot-policy.ts  bot-store.ts  message-store.ts
  tickets/          ticket-row.ts  tickets.service.ts  tickets.controller.ts  tickets.module.ts
  events/           draft-projection.repository.ts  events.service.ts  events.controller.ts  events.module.ts
apps/assistant-worker/
  src/modules/assistant-worker/
    assistant-worker.module.ts
    inbox/  drafts/  bot/  support/  execution/  knowledge/  model/
  test/             worker-runtime.cjs  assistant-evaluation.cjs  assistant-evaluation.json
apps/web/src/
  entities/ticket/api/       endpoints.ts  tickets.ts
  entities/ticket/ui/        ticket-list.tsx  ticket-status.tsx  ticket-status.css
  features/chat/model/       copilot-trigger.ts  use-ticket-draft.ts  use-ticket-history.ts  ...
  features/appearance/       model/  ui/
  widgets/ticket-list/       ticket-dashboard.tsx
  widgets/ticket-workspace/  workspace-navigation.tsx  workspace-navigation.css  ...
```

## 2. Ограничения и контрольные сценарии

- Работай только внутри корня репозитория. Состав исходников определяй по Git. Не исследуй, не переноси и не правь локальные игнорируемые файлы. Используй версионируемые `.env.example` и `infra/production.env.example`. Не складывай инструкции в `docs/` — `.gitignore` исключает содержимое, кроме исключения для `docs/screenshots/`.
- Не меняй зависимости, версии, формат модулей, команды запуска, маршруты, тексты интерфейса, HTTP-коды, cookie, события, SQL, миграции, списки разрешённых путей, промпты, таймауты и режимы AI. Не добавляй глобальный `common`, новые сервисы, шину событий или универсальный репозиторий.
- Сохрани `src/main.ts`, `src/app.module.ts`, `src/config/env.schema.ts`, `src/platform/` обоих сервисов. Оставь API `src/seed.ts`, `src/provision-user.ts` и worker `src/index-knowledge.ts` на месте. Сохрани `GET /` с `Hello World!` у обоих сервисов. Он покрыт тестами, у API также входит в OpenAPI.
- Переноси исходник, его локальные тесты и ссылки на него за один проверяемый шаг. Сохрани текущие соглашения Jest `src/**/*.spec.ts` и `test/`, Vitest `tests/unit/`, Playwright `tests/e2e/` и `tests/session/`, Node test runner `*.cjs`. Не смешивай переезды с массовым форматированием.
- После каждого этапа проверь `git diff --check`, `git diff --stat` и `git status --short`, включая новые файлы. При сбое останови следующий зависимый этап, исправь причину и повтори проверку. Для отката верни только свои изменения текущего этапа. Чужие правки сохраняй. Если коммиты согласованы, следуй `AGENTS.md` и `CONTRIBUTING.md`, проверяй английское сообщение через `pnpm lint:commits` до коммита.

| Риск | Что должно остаться истинным | Где проверить |
| --- | --- | --- |
| Незаметное расширение схем | Роли `bot` и `system` допустимы в истории, но отклоняются в `kafkaMessageCreatedSchema`. Старый черновик без необязательных полей валиден. | Этап 4 |
| Повтор при передаче от бота | Повторный запрос с тем же UUID не добавляет сообщения и вторую запись outbox. Владелец видит историю, резюме доступно оператору. | Этап 5 |
| Устаревший результат | Старый lease или повтор события не перезаписывает актуальный ответ. После сообщения оператора устаревший черновик не предлагается к отправке. | Этапы 5–7 |
| Смешение знаний | Внутренняя статья доступна черновику, но не попадает в ответ первой линии. Чужой заказ не раскрывается. | Этап 6 |
| Смена заявки в браузере | Данные черновика не переходят в другую заявку. После reconnect история восстанавливается без дублей. Тема, фокус и ввод сохраняют прежнее поведение. | Этапы 7 и 9 |

## 3. Зафиксировать исходное состояние

- [x] Прочитай корневой и оба вложенных `AGENTS.md`, все README, `CONTRIBUTING.md`, `PRODUCTION.md`, манифесты пакетов и оба workflow. Из корня выполни команды ниже. Если HEAD изменился, пересчитай файлы и уточни пути. Не перезаписывай новые изменения по старой карте.

```bash
git rev-parse --show-toplevel
git rev-parse --short HEAD
git status --short
git ls-files --cached --others --exclude-standard
git ls-files --cached --ignored --exclude-standard
node --version
pnpm --version
```

- [x] Исключи из анализа совпадения последней команды Git, если они появились. Запиши исходный HEAD и состояние дерева. Проверь версии по `.node-version` и корневому `package.json`.
- [x] До переносов выполни проверки 9.1–9.3 на чистом одноразовом стенде. Сохрани в отчёте результаты, число тестов по наборам, список маршрутов Next.js, публичные имена contracts и четыре изображения `reference views` из Playwright. Зафиксируй уже имеющиеся сбои отдельно. Не исправляй посторонние ошибки в рамках переносов.
- [x] Сними список экспортов до разделения. Первая команда проверяет значения через публичный вход пакета, вторая даёт исходный перечень типов и значений. На исходном HEAD ожидаются 43 значения и 39 типов. Сравнивай имена, а не только количество.

```bash
pnpm --filter @support-desk/api exec node -e "console.log(Object.keys(require('@support-desk/contracts')).sort().join('\n'))"
git show HEAD:packages/contracts/src/index.ts | grep -E '^export (const|type) ' | awk '{print $2, $3}' | sort
```

- [x] Для каждого нового теста поведения сначала запусти его на старых путях и получи зелёный результат. Для теста нового расположения сначала убедись, что он падает именно из-за отсутствующего файла. После переноса запусти тот же сценарий снова. Не ослабляй утверждения и не отключай тесты ради прохождения.

## 4. Разделить контрактные схемы и сохранить публичные экспорты

Все пути таблицы относительно `packages/contracts/src/`. Сейчас определения находятся в `index.ts`. Новые файлы импортируют друг друга напрямую в направлении от специализированных схем к базовым. Внутри пакета не импортируй `index.ts`.

| Создать | Перенести из исходного файла |
| --- | --- |
| `primitives.ts` | `uuidSchema`, `utcDateTimeSchema`, `userRoleSchema`, `positiveIntSchema`, `messageMaxLength`, `messageTextSchema`, `limitInputSchema`. Только внутренние экспорты. |
| `errors.ts`, `session.ts` | В первый файл коды и форму ошибки. Во второй имя cookie, email, пользователя, вход и `me`. |
| `tickets.ts` | Лимиты заявки, статус, состояние и причины передачи бота, клиентское действие, resolution, сводка, полная заявка, создание, список, параметры, категории и заказы. |
| `messages.ts` | Роли авторов, сообщение, создание, пагинация и история, включая проверку совместимости курсоров. |
| `drafts.ts` | `draftCitationSchema`, `draftSchema`, `draftResponseSchema` и их типы. |
| `assistant.ts` | Контекст, внутреннее решение бота, claim, complete, результат инструмента заказа. Сохрани `botDecisionSchema` внутренней. |
| `kafka.ts`, `socket.ts` | В первый файл топики, конверт и обе схемы событий v1. Во второй имена событий, подписку, подтверждение, схемы уведомлений и presence. |

- [x] Расширь `packages/contracts/test/contracts.test.cjs`. В существующем тесте Kafka подставь в корректный payload по очереди `bot` и `system`, ожидай `safeParse(...).success === false`. Для соответствующих полных сообщений ожидай `true`. Сохрани тест старой формы `draftEvent`. Запусти `pnpm --filter @support-desk/contracts run test`.
- [x] Перенеси типы `z.infer` вместе со схемами. В `index.ts` оставь явные `export { ... }` и `export type { ... }` ровно для прежних имён. Не открывай подмаршруты пакета. Сохрани идентичность ссылок, например `socketMessageCreatedSchema === messageSchema`, и строгую проверку лишних полей.
- [x] Выполни `pnpm --filter @support-desk/contracts run typecheck`, повтори тест, затем `pnpm -r run typecheck`. Сравни результат первой команды экспорта из этапа 3 с исходным. Сверь именованные реэкспорты типов с сохранённым перечнем. Проверь, что потребители импортируют только `@support-desk/contracts` и что `package.json` по-прежнему публикует только `.`.

## 5. Уточнить границы модулей API

Пути относительно `apps/support-api/src/modules/`. Сохрани `auth`, `health`, `realtime` и публичные методы сервисов. Сейчас `MessagesModule` использует `BotModule`, тот использует `TicketsModule` и `RealtimeModule`, а `RealtimeModule` использует `TicketsModule`. Одновременно код операций бота читает хранилище сообщений, а `BotService` импортирует функцию из `InternalService`. Не добавляй обратных импортов Nest-модулей, повторных провайдеров и `forwardRef`.

### 5.1. Собрать операции одной транзакции

- [x] В `apps/support-api/test/bot.integration.cjs` добавь сценарий `replays immediate handoff without duplicating history or outbox`. Дважды создай обращение с одним `clientRequestId` и описанием «Позовите оператора». Сверь одинаковый ID, `waiting_agent`, роли истории `customer, system`, одну запись `support.outbox` по `event_key` этой заявки с ID первого сообщения в данных события. Проверь отсутствие `handoff` у клиента и `handoff.reason === 'requested'` у оператора. Используй текущие помощники теста и раздел 9.2.
- [x] Создай `conversation/` для общих операций над диалогом. Перенеси `messages/message-store.ts` → `conversation/message-store.ts`, `bot/bot-store.ts` → `conversation/bot-store.ts`, `bot/bot-policy.ts` и `bot/bot-policy.spec.ts` → `conversation/` с теми же именами.
- [x] Из `internal/internal.service.ts` выдели `ContextTicketRow` и `loadAssistantContext(manager: EntityManager, ticketId: string, sourceMessageId: string | null): Promise<AssistantTicketContext>` в `conversation/assistant-context.ts`. Сохрани `null` для последнего сообщения при claim, выборку не более 30 сообщений до `triggerSeq` и хронологический порядок. `InternalService` сохраняет `REPEATABLE READ` и проверку принадлежности заказа.
- [x] Исправь импорты в `bot/bot.service.ts`, `messages/messages.service.ts`, `tickets/tickets.service.ts`, `internal/internal.service.ts` и перемещённых файлах. Внутри `conversation/` допустимы прямые импорты соседей, библиотек и contracts. Не создавай там Nest-модуль, пул соединений или вложенные транзакции. Тот же `EntityManager` должен обслуживать блокировку строки, назначение `seq`, запись сообщения и outbox.
- [x] Выполни для API `pnpm --filter @support-desk/api run test` и `pnpm --filter @support-desk/api run test:e2e`. Пересобери API и прогони `test:integration`, `test:bot` на одноразовых данных по 9.2. Проверь повторы после закрытия, конфликт при другом тексте, поздний результат бота и однократное подтверждение.

### 5.2. Отделить представление заявки и сохранение черновика

- [x] Из `tickets/tickets.service.ts` вынеси `TicketRow`, `ticketColumns`, `summaryColumns`, `toSummary(row: TicketRow): TicketSummary` и `toTicket(row: TicketRow, role: User['role'] = 'customer'): Ticket` в `tickets/ticket-row.ts`. В `tickets/ticket-row.spec.ts` проверь на одной строке с заполненным резюме, что `toSummary` и `toTicket(row)` его не раскрывают, а `toTicket(row, 'agent')` возвращает причину и текст. В сервисе оставь переходы статусов, таймер, Redis и `onStatusChanged`.
- [x] До изменения `EventsService` расширь `apps/support-api/test/realtime.integration.cjs`. Там уже проверяются повтор `fresh`, запоздалый `late` и число уведомлений. Перед первой отправкой `fresh` отправь через `producer.send` в тот же топик с тем же ключом сырое значение `'{'` без `JSON.stringify`. Проверь новую запись `support.kafka_inbox` с причиной `Invalid JSON message` по topic, partition и offset отправки, затем обработку `fresh`. После обработки `late` проверь ровно одну запись inbox для `fresh.eventId`. Запусти `test:events` по 9.2.
- [x] Из `events/events.service.ts` перенеси `TicketDraftRow`, `toDraft`, `getDraft`, `persistDraftEvent` и `persistRejection` в `events/draft-projection.repository.ts`. Зарегистрируй `DraftProjectionRepository` с `PgService` в `events/events.module.ts` один раз. Сохрани `getDraft(ticketId: string): Promise<{ draft: Draft | null }>` и `persistDraftEvent(topic: string, partition: number, offset: string, rawPayload: string | null, messageKey: string | null): Promise<Draft | null>`. Оставь `persistRejection` приватным.
- [x] В `EventsService` делегируй чтение и запись проекции. Сохрани управление Kafka, публикацию outbox и порядок «завершение транзакции → уведомление при наличии нового черновика → подтверждение offset». Не меняй контроллер, ограничения роли, проверку ключа, уникальность inbox, блокировки и отбор последнего человеческого сообщения.
- [x] Пересобери оба сервиса. Запусти для API `lint`, `typecheck`, `test`, `test:e2e` через `pnpm --filter @support-desk/api run <script>`, затем `test:events` и `test:ai` по 9.2. Сверь пути OpenAPI и ответы readiness по `test/app.e2e-spec.ts`.

## 6. Разделить worker и изолировать межсервисные тесты

### 6.1. Сначала убрать зависимость тестов от внутреннего дерева worker

- [x] Создай `apps/assistant-worker/test/worker-runtime.cjs` как единственную точку доступа интеграционных тестов API к сборке worker. Экспортируй `workerEntry = require.resolve('../dist/main.js')`, функцию `loadWorkerModule()`, возвращающую `require('../dist/app.module').AppModule`, и функцию `loadAssistantTools()`. Последняя возвращает `FixtureAssistantModel`, `OpenAiAssistantModel`, `indexFixturePolicies`, `KnowledgeRepository`, `DraftJobRepository`, `createAssistantModel`, `validateWorkerEnv` и существующие `cases`, `measureRetrieval`, `assessDraft` из соседнего `assistant-evaluation.cjs`. Используй явные `require` внутри функций. Не запускай `main.js` при импорте.
- [x] В `apps/support-api/test/assistant.integration.cjs` используй `require('../../assistant-worker/test/worker-runtime.cjs')`, деструктурируй инструменты, передай `[workerEntry]` в `spawn`. Сохрани передачу окружения и завершение дочернего процесса. В соседнем `realtime.integration.cjs` вызывай `loadWorkerModule()` после установки тестовых переменных. Оставь импорты собственной сборки API на месте. Не подключай тестовый файл к рабочему коду приложений.
- [x] До переноса worker собери оба сервиса и выполни `test:events`, `test:ai` по 9.2. Сравни результаты с исходными. Поиск `git grep -n 'assistant-worker/dist' -- apps/support-api/test` должен вернуть пустой ответ.

### 6.2. Переместить файлы по сценариям

База таблицы — `apps/assistant-worker/src/modules/assistant-worker/`. Оставь здесь `assistant-worker.module.ts` как место регистрации провайдеров. Переноси группы по одной, сразу обновляя импорты, включая типы, тесты, `src/index-knowledge.ts` и `test/worker-runtime.cjs`.

| Целевой каталог | Исходные файлы и результат |
| --- | --- |
| `inbox/` | `assistant-worker.service.ts` — жизненный цикл Kafka consumer. Рядом `message-created.processor.ts` и `message-created.processor.spec.ts`. |
| `drafts/` | `draft-runner.service.ts`, `draft-job.repository.ts`, `draft-outbox.service.ts`. Здесь живут аренда, повторные попытки, сохранение и отправка черновика. |
| `bot/` | `bot-runner.service.ts`, `bot-runner.spec.ts`. Из сервиса выдели в `conversation-turn.ts` типы контекста и функции `declinesSolution`, `joinedCustomerMessages`, `deriveConversationTurn`, `offeredSourceIds` с исходными сигнатурами. Обнови прямые импорты тестов. |
| `support/` | `support-client.ts` и `support-client.spec.ts`. Для методов `context` и `orderStatus` определи локальный тип `MessageRef = { ticketId: string, sourceMessageId: string }`. Клиент использует только эти два поля и больше не импортирует репозиторий заданий. |
| `execution/` | `draft-attempt.ts` и `draft-attempt.spec.ts`. Бюджет времени и отмену используют оба runner, клиент и модель. Сохрани имена классов и сроки. |
| `knowledge/` | Из `knowledge.ts` вынеси `KnowledgeRepository` в `knowledge.repository.ts`, а `policies`, `IndexablePolicy`, `indexFixturePolicies` и `indexPolicies` в `index-policies.ts`. CLI использует вторую часть, оба runner используют первую. |
| `model/` | Перенеси `configured-model.ts`, `assistant-model.ts`, `assistant-model.spec.ts`, `open-ai-assistant-model.spec.ts`. После проверки путей раздели реализацию по 6.3. |

- [x] До выделения поиска в fixture-ветке `assistant.integration.cjs` добавь проверку видимости знаний. В отдельной откатываемой транзакции временно скрой `shipping-times` для модели fixture. Передай в `KnowledgeRepository` источник, выполняющий запросы через менеджер этой же транзакции. Для запроса «Срок доставки» обычный `find` включает статью, `find(fixture, query, undefined, true)` исключает её. Используй `aiDb.createQueryRunner()`, `startTransaction()`, в `finally` выполни `rollbackTransaction()` и `release()`. После отката исходные семь статей и результаты оценки должны сохраниться.
- [x] Проверь относительные пути к `config` и `platform` на новой глубине. В `bot-runner.spec.ts` проверь четвёртый аргумент поиска `true` и отмену обработки при остановке. Сохрани однократную регистрацию восьми провайдеров, порядок запуска и остановки. Не добавляй второй экземпляр consumer, runner или relay.
- [x] Выполни `pnpm --filter @support-desk/worker run build`, затем `test` и `test:e2e` этого пакета. Проверь загрузку инструментов командой ниже из корня. Она не должна запускать сервис.

```bash
node -e "const w=require('./apps/assistant-worker/test/worker-runtime.cjs'); console.log(w.workerEntry, Object.keys(w.loadAssistantTools()).sort())"
```

### 6.3. Разделить реализацию модели

- [x] В `model/assistant-model.ts` оставь интерфейсы, типы ходов модели, `AssistantFailure`, коды ошибок, размерность и базовые Zod-схемы, от которых выводятся типы. Экспортируй необходимые соседям схемы внутри каталога. Не импортируй реализации обратно.
- [x] В `model/order-status.ts` вынеси распознавание заказа, ожидаемый номер, проверку аргументов и продолжения вызова, `isOrderStatusQuestion` и `reportsOrderStatus`. В `model/draft-policy.ts` помести `validateDraft`, `requestedPolicy`, `reviewDraft`, `fixtureDraft`, `orderStatusText` и их константы. Для общего шаблона `returnQuestion` оставь одно определение. Не меняй регулярные выражения и порядок проверок.
- [x] В `model/fixture-assistant-model.ts` перенеси `FixtureAssistantModel` и `topics`. В `model/open-ai-assistant-model.ts` перенеси `OpenAiAssistantModel`, формирование запросов и разбор ответов. Связанный блок инструкций, схемы и разбора ответа бота выдели в `model/open-ai-bot-turn.ts` с `botInstructions`, `botTurnResponseFormat`, `readBotTurn`. Не дублируй классы, для которых используются `instanceof`.
- [x] Обнови `configured-model.ts`, прямые импорты обоих runner, клиента, индексации, спецификаций и `worker-runtime.cjs`. Сохрани `createAssistantModel(config: ModelConfig): AssistantTurnModel`, три режима, векторы из 256 чисел, отличия OpenRouter, правила цитирования, MCP и ручной проверки черновика.
- [x] Для worker прогони `lint`, `typecheck`, `test`, `test:e2e`, `build`. На свежем стенде выполни `test:events`, `test:ai`, `test:bot` в порядке 9.2. Проверяй mock-провайдер и fixture без реальных запросов к платным моделям. Проверь отказ модели, неизвестный источник, неверный номер заказа, истёкшую аренду, повтор и завершение процесса по SIGTERM.

## 7. Уточнить границы web

Базовый путь — `apps/web/src/`. Целевое направление импортов — `app → widgets → features → entities → shared`. Допустим прямой импорт с любого нижнего уровня. Внутри одного функционального каталога можно импортировать соседние файлы. Сохрани прямые относительные импорты и границы `'use client'` и `server-only`. Не объединяй клиентский и серверный код общим файлом реэкспортов.

### 7.1. Разделить построение URL и браузерные запросы

- [x] Создай `apps/web/tests/unit/ticket-endpoints.test.ts`. Сначала импортируй функции из `entities/ticket/api/tickets.ts`. Проверь `ticketPath('a/b') === '/api/tickets/a%2Fb'` и `ticketMessagesPath('abc') === '/api/tickets/abc/messages?limit=30'`. Выполни `pnpm --filter @support-desk/web run test`.
- [x] Перенеси `ticketPath` и `ticketMessagesPath` в `entities/ticket/api/endpoints.ts` по образцу сессии, сохрани литеральные типы. Обнови тест, `tickets.ts`, `app/(protected)/tickets/[id]/page.tsx` и хук черновика. Серверная страница должна получать эти функции без импорта `browser-client.ts`. Одноимённое регулярное выражение в `app/api/[...path]/route.ts` отвечает за допуск запросов и остаётся на месте.
- [x] Перемести `entities/ticket/model/use-ticket-draft.ts` и `widgets/ticket-workspace/copilot-trigger.ts` в `features/chat/model/`. Там уже находятся история и очередь отправки. Обнови `widgets/ticket-workspace/live-ticket-workspace.tsx` и `apps/web/tests/unit/copilot-trigger.test.ts`. Сохрани `findCopilotTrigger`, вызов хука без условий, ограничения роли и назначения, ключ запроса с ID заявки и сообщения, проверку `triggerSeq`, отписку от событий и повторную загрузку после reconnect.
- [x] Прогони для web `typecheck` и `test`. Сверь обработку последнего сообщения клиента после `bot/system`, скрытие черновика после ответа оператора и URL начальной истории. Не меняй `key={id}` у `LiveTicketWorkspace` и хранение неотправленных сообщений.

### 7.2. Разместить общие представления и оформление у владельцев

- [x] Перенеси `widgets/ticket-list/ticket-list.tsx` в `entities/ticket/ui/ticket-list.tsx` рядом с `ticket-status.tsx`. Представление получает данные и действия через props. Исправь импорты в нём, `widgets/ticket-list/ticket-dashboard.tsx` и `widgets/ticket-workspace/live-ticket-workspace.tsx`. Запросы очереди и назначение оставь в dashboard. Сохрани варианты списка, таблицы и недавних диалогов.
- [x] Перенеси `widgets/workspace-navigation/workspace-navigation.tsx` и соседний CSS в `widgets/ticket-workspace/` рядом с единственным потребителем `ticket-workspace.tsx`. Исправь импорт в нём и `tests/unit/workspace-navigation.test.tsx` относительно `apps/web/`. Сохрани связь компонента с CSS и возврат фокуса после навигации.
- [x] Объедини `features/theme/` и `features/snow/` в `features/appearance/`. В `model/` оставь `theme-cookie.ts`, в `ui/` размести `appearance-controls.tsx`, `theme-picker.tsx`, `snow-provider.tsx`, `snow-toggle.tsx`, `snow.css`. Компоненты оформления импортируют соседей напрямую. Обнови `app/layout.tsx`, страницу отдельной заявки, `widgets/app-header/app-header.tsx`, компоненты рабочего пространства и тесты `theme-picker`, `snow-toggle`, `workspace-navigation`.
- [x] В `app/globals.css` обнови только путь к `snow.css`. Сохрани порядок подключения Tailwind, токенов, стилей рабочего пространства и снега. Общие правила оформления оставь на прежней позиции в каскаде. Проверь относительные импорты остальных CSS и URL `/chat-pattern.svg` из `public/`.
- [x] Из корня последовательно выполни команды ниже. Убедись, что Vitest нашёл исходные 17 файлов плюс новые, а Playwright запускает все семь файлов `tests/e2e/*.spec.ts`. Сравни изображения из `responsive-workspace.spec.ts` до и после в одном браузере и окружении. Само сохранение снимков не проверяет визуальное совпадение.

```bash
pnpm --filter @support-desk/web run lint
pnpm --filter @support-desk/web run typecheck
pnpm --filter @support-desk/web run test
pnpm --filter @support-desk/web run build
pnpm --filter @support-desk/web run test:browser
```

- [x] Сверь светлую и тёмную темы, системный режим, снег и reduced motion, ширины 320–1920 px, мобильное меню и фокус, ввод при смене заявки, недоступность устаревшего черновика, обновление очереди. Реальные сессии, отправку и восстановление связи проверь отдельно в 9.2.

## 8. Синхронизировать документацию и пути

- [x] Обнови `README.md`. В начале опиши роли клиента, оператора и помощника, карту каталогов, имена пакетов, путь сообщения и различия первой линии и черновика. Дай ссылки на README каждого приложения, contracts, `CONTRIBUTING.md`, `PRODUCTION.md` и три коллекции Postman. Сохрани заголовок «Автоматическая первая линия» и материал про OpenRouter, включая выбор моделей, стоимость по умолчанию и переиндексацию.
- [x] Покажи в README запуск с нуля на отдельной локальной БД. Укажи версии, Docker Compose, `pnpm install --frozen-lockfile`, создание нового окружения из шаблона без перезаписи существующего, общий `ASSISTANT_API_TOKEN` через `openssl rand -hex 32`, `AI_MODE=fixture`, `pnpm infra:up`, `pnpm db:bootstrap`, `pnpm migrate`, `NODE_ENV=development DEMO_SEED=1 pnpm seed`, `pnpm ai:index`. Далее в трёх терминалах `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:web`. Укажи адреса, проверку готовности, тестовые роли по `seed.ts`, настройку `DEMO_PASSWORD` для новых аккаунтов и остановку через `pnpm infra:down` без удаления данных. Не публикуй секреты.
- [x] Замени шаблон `apps/support-api/README.md` картой модулей, границами `conversation/` и `platform/`, ссылками на схемы, OpenAPI, роли PostgreSQL, CLI и команды Jest/интеграции. Замени шаблон `apps/assistant-worker/README.md` описанием двух процессов обработки, дедупликации, lease, знаний, `customerVisible`, индексации, параметров моделей и тестов. Используй реальные порты по умолчанию 3001 и 3002 из `env.schema.ts`.
- [x] Создай `apps/web/README.md` с картой маршрутов и слоёв, портом 3000, SSR, proxy, `WEB_API_ORIGIN` при сборке и запуске, standalone, Vitest и различиями двух конфигураций Playwright. В `packages/contracts/README.md` добавь карту файлов, уточни необязательные поля `Draft` и цитат по схемам. Укажи, что публичный импорт остаётся корневым.
- [x] В `PRODUCTION.md` замени фиксированное имя ветки в примере первого PR на указание использовать текущую рабочую ветку. Сверь ссылки на README и CLI. Сохрани путь `infra/production.env.example`, команды выпуска и отката. Не меняй инструкции агентов, workflow и конфигурацию окружений в рамках правок документации.
- [x] Проверь все локальные Markdown-ссылки относительно содержащего файла, регистр путей и якоря. Сопоставь команды с `scripts` нужного пакета. Для коллекций проверь разбор JSON и сохранение числа запросов. Выполни документированный первый запуск на одноразовых данных, проверь `/login` на web и `/health/live`, `/health/ready` у обоих сервисов. Останови свои процессы до запуска автоматических тестов.

## 9. Итоговая проверка без публикации и деплоя

Прогони весь набор на чистой сборке конечного дерева. Повтори процедуру исходного замера с теми же версиями, отдельными тестовыми данными и браузером. Не полагайся на старые артефакты после переезда файлов. Записывай для каждой команды код завершения, пройденные, пропущенные и упавшие тесты. Корневой `pnpm -r run test` не запускает интеграционные и браузерные сценарии.

### 9.1. Сборка, статические проверки, Jest, Vitest и браузер с fake API

- [x] Воспроизведи job `install` из [ci.yml](.github/workflows/ci.yml). Запускай команды последовательно. Для отсутствующих системных библиотек Chromium используй проверку запуска и условную установку из шага `Set up Chromium headless shell` в одноразовом runner.

```bash
pnpm install --frozen-lockfile
pnpm -r run build
pnpm -r run lint
pnpm -r run typecheck
pnpm -r run test
pnpm -r run test:e2e
pnpm --filter @support-desk/web exec playwright install --only-shell chromium
pnpm --filter @support-desk/web run test:browser
```

- [x] Ожидай успешную сборку всех четырёх пакетов, отсутствие ошибок проверок, прохождение contracts, обеих групп Jest, Vitest и Playwright. Сравни исходные публичные экспорты и маршруты. Проверь ответы API `503 SERVICE_UNAVAILABLE` и `400 VALIDATION_ERROR` для readiness, а у worker — `503` с `{ status: 'unavailable' }`. В браузере с fake API часть тестов специально закрывает WebSocket.

### 9.2. PostgreSQL, Redis, Kafka и полный пользовательский путь

**Только на одноразовом стенде.** В [job database](.github/workflows/ci.yml) есть `TRUNCATE`, в интеграционных тестах — удаление данных и управление контейнерами, в завершении CI — удаление томов. Выполняй шаги в новом изолированном runner без пользовательских настроек, внешних адресов и рабочих БД. Не копируй очистку CI в обычный рабочий каталог. Dev Compose фиксирует порты 5432, 6379, 9092, Playwright занимает 3100–3102. Уникальное имя Compose не устраняет конфликт портов.

- [x] Воспроизведи локально шаги job `database` в их порядке, включая установку зависимостей, создание временного окружения из `.env.example` в чистой копии, загрузку переменных для каждого шага и сброс тестовых данных между группами. Задай уникальный `COMPOSE_PROJECT_NAME` для всего прогона. Оставь `AI_EVAL_LIVE` и `PLAYWRIGHT_RELEASE_ORIGIN` незаданными. Не подставляй реальные ключи провайдеров.
- [x] Запусти `pnpm infra:up`, `pnpm db:bootstrap`, дважды `pnpm migrate`. На первом запуске проверь все 10 миграций `support` и 5 миграций `ai`, на втором — отсутствие повторного применения. Выполни проверку ниже. Ожидай успешное завершение и откат пробных операций.

```bash
pnpm infra:compose exec -T postgres sh -ec \
  'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' \
  < infra/postgres/check-boundaries.sql
WEB_API_ORIGIN=http://127.0.0.1:3101 pnpm --filter @support-desk/web run build
pnpm --filter @support-desk/web exec playwright install --only-shell chromium
NODE_ENV=test DEMO_SEED=1 pnpm --filter @support-desk/api run seed
```

- [x] Для таблицы используй форму `pnpm --filter @support-desk/<package> run <script>`. Блоки переменных и сбросов выполняй дословно из шагов CI в тестовом runner. Для API передавай `REST_TEST_DATABASE_URL="$API_DATABASE_URL"` и `REST_TEST_MIGRATION_URL="$API_MIGRATION_DATABASE_URL"`. Для первых трёх интеграционных запусков нужен также `REST_TEST_REDIS_URL="$REDIS_URL"`. Для `test:events` и `test:ai` нужны `EVENTS_TEST_WORKER_DATABASE_URL="$WORKER_DATABASE_URL"`, `EVENTS_TEST_WORKER_MIGRATION_URL="$WORKER_MIGRATION_DATABASE_URL"` и `EVENTS_TEST_KAFKA_BROKERS="$KAFKA_BROKERS"`. Не запускай эти группы параллельно.

| Порядок | Пакет и скрипт | Условия и критерий успеха |
| ---: | --- | --- |
| 1 | web `test:session` | Вход, HttpOnly cookie, SSR, возврат на локальный URL, истечение и выход из одной сессии. |
| 2 | web `test:tickets` | После сброса авторизации проверь изоляцию заявок и заказов, гонку за назначение, статусы и пагинацию. |
| 3 | api `test:integration` | После сброса данных браузера задай пустой `KAFKA_BROKERS`. Проверь REST, права, курсоры, идемпотентность и откат транзакций. |
| 4 | api `test:events` | Передай `EVENTS_TEST_KAFKA_CONTAINER` и `EVENTS_TEST_REDIS_CONTAINER` из `pnpm --silent infra:compose ps -q kafka` и аналогично для `redis`. Убедись в принадлежности контейнеров стенду. Проверь восстановление, presence, outbox и повторную доставку. |
| 5 | api `test:ai` | Проверь семь fixture-статей, поиск, MCP, повторные попытки, аренду, проекцию и отказ от устаревшего черновика. |
| 6 | api `test:bot` | Проверь первую линию, debounce, передачу, закрытие, лимиты, таймаут и восстановление. Тест сам включает первую линию и отключает Kafka. |
| 7 | web `test:chat` | После сброса данных браузера задай `PLAYWRIGHT_KAFKA_BROKERS="$KAFKA_BROKERS"`. Проверь reconnect, историю, обе очередности POST и Socket.IO и повтор с тем же UUID. |
| 8 | web `test:release` | После сброса авторизации выполни `AI_MODE=fixture pnpm --filter @support-desk/worker run ai:index`, передай тот же `PLAYWRIGHT_KAFKA_BROKERS`. Проверь standalone web, API и worker вместе, получение и отправку ответа оператором. |

- [x] Отдельно проверь сквозную первую линию на свежих демоданных с `AI_FIRST_LINE_ENABLED=true`, общим тестовым токеном, проиндексированным fixture и всеми тремя процессами. В одном обращении спроси о сроках доставки и подтверди решение. Ожидай закрытие без оператора. В другом после ответа бота вызови оператора, проверь очередь, историю, видимость резюме только оператору и доступность черновика после назначения. Это дополняет `test:bot`, который сам отправляет решения за worker.
- [x] При сбое собери логи тестовых сервисов без секретов. Останови только созданные процессы и освободи ресурсы одноразового стенда. Не удаляй данные существующего dev-проекта.

### 9.3. Production-сборка и контроль дерева

- [x] На изолированном Docker runner выполни `bash infra/smoke-production.sh` со сборкой образов. Скрипт создаёт свой проект и удаляет его по завершении. Ожидай `Production containers passed HTTP smoke checks.` Проверь доступность login, readiness, Socket.IO, закрытые маршруты, создание пользователя, Secure cookie и индексацию файла знаний. Не запускай публикацию, SSH, `infra/deploy.sh` или workflow на `main`.
- [x] Сверь `COPY` трёх Dockerfile, `context: ..` в Compose, `dist/platform/db/migration.data-source.js`, `dist/seed.js`, `dist/provision-user.js`, `dist/index-knowledge.js`, путь standalone `apps/web/server.js` и список `cp --parents` в [production-images.yml](.github/workflows/production-images.yml). Проверь, что исходные миграции, lockfile, конфигурация поставки и коллекции Postman не изменились.
- [x] Проверь старые пути в импортах, динамических загрузках, моках и CSS. Для следующих двух поисков ожидается отсутствие совпадений (код 1). Флаг `--untracked` включает новые файлы с учётом правил игнорирования.

```bash
git grep --untracked -nE 'assistant-worker/dist|\.\./internal/internal\.service|messages/message-store|bot/bot-(store|policy)' -- apps/support-api
git grep --untracked -nE 'features/(theme|snow)/|entities/ticket/model/use-ticket-draft|widgets/ticket-workspace/copilot-trigger|widgets/workspace-navigation/|ticket-list/ticket-list' -- apps/web
git diff --check
git diff --cached --check
git status --short
```

- [x] Сопоставь изменения с исходным HEAD, включая переезды и неотслеживаемые файлы. Проверь отсутствие обратных импортов в `conversation/`, ссылок на внутренности contracts, импортов соседних приложений из рабочего кода, циклов между новыми файлами и пропавших тестов. Сверь граф по разрешённым относительным путям, включая `import type` и реэкспорты.
- [x] Подготовь отчёт с фактическими переносами, изменившимися зависимостями, командами и результатами до и после. Перечисли отклонения, пропуски и остаточные риски. Завершай работу только при успешных обязательных проверках и отсутствии необъяснённых изменений поведения. Если какой-либо набор недоступен, укажи причину и конкретные непроверенные сценарии. Не заявляй о полной совместимости без подтверждения.

## Журнал выполнения

Исходный HEAD `0c802bb`, ветка `main`, 273 отслеживаемых файла и только `?? plan.md`. Рабочая ветка `refactor/project-structure`. Node 26.13.0, pnpm 12.26.0. Сохранены 43 значения и 39 типов. Проверки идут в отдельных копиях внутри проекта с собственным Git-корнем для Oxlint и отдельным Compose. Этап 4 сохраняет вход для 5–7, адаптер 6.1 предшествует переносам 6.2–6.3, документация и финальный прогон используют итоговое дерево. По требованию пользователя журнал ведётся здесь, без коммитов.

Этап 3. На исходном дереве install, build, lint, typecheck, unit (contracts 11, API 17, worker 103, web 78), HTTP E2E (7 и 4), Chromium с fake API (46) завершились с кодом 0. Все 9 маршрутов и четыре reference views сохранены для сравнения. Миграции 10+5 и повтор 0, SQL boundaries, REST 4, events 1, AI 4, bot 7, chat 4, release 1, отдельный сценарий первой линии 1 и production smoke прошли. Исходные сбои с кодом 1 у session (6/7, переход во время focus) и tickets (3/4, таймаут гонки назначения). Повторяю без изменения тестов.

Этап 4. На обоих путях contracts 11/11, проверка типов всего монорепозитория прошла. Имена 43 значений, 39 типов и идентичность socketMessageCreatedSchema совпадают, подмаршрутов нет.

Этап 5.1. Повтор немедленной передачи прошёл до и после переноса. API unit 17, E2E 7, REST 4 и bot 8 прошли, обратных связей в conversation нет.

Этап 5.2. Новый тест ticket-row до переноса сообщил Cannot find module, затем прошёл. Новый тест некорректного JSON и повтора прошёл до и после. Сборки, API lint, typecheck, unit 18, HTTP 7, events 1, AI 4 прошли.

Этап 6.1. Адаптер загружает сборку без запуска main. Обе сборки, events 1, AI 4, worker 103 прошли. До переноса поиска проверены транзакционная видимость статьи и четвёртый аргумент find. В тестах API нет assistant-worker/dist.

Этап 6.2. Переносы проверены сборкой, worker unit 103 и HTTP E2E 4. Для E2E после EPERM разрешён локальный порт. Адаптер загрузил 10 ожидаемых инструментов и не запустил сервис.

Этап 6.3. Worker lint без предупреждений, typecheck, unit 103, HTTP 4, build, events 1, AI 4, bot 8 прошли на свежем стенде. Проверены fixture и mock, живые ключи не использовались.

Этап 7.1. Обе проверки URL прошли до и после. Web typecheck и 80 тестов из 18 файлов прошли. Проверены ключ страницы и изоляция запроса черновика.

Этап 7.2. Web lint, typecheck, 80/80 Vitest, build и 46/46 Playwright прошли. Снимки desktop/mobile в светлой и тёмной темах побайтно совпали. Проверены импорты CSS и наличие chat-pattern.svg.

Этап 8. Все 31 локальная ссылка, якоря, команды пакетов и Postman (42/33/20) проверены. На новом Compose запуск по README, индексация 7 статей, login, live и ready обоих сервисов вернули ожидаемые результаты. Процессы остановлены.

Этап 9.1 и сверка дерева. В новой копии все команды 9.1 завершились с кодом 0. Unit 11+18+103+80, HTTP 7+4, fake API 46, пропусков и падений нет. Маршруты до и после совпадают — /, /_not-found, /api/[...path], /desk, /icon.svg, /login, /tickets, /tickets/[id], /tickets/new. Прошли проверки readiness, OpenAPI, 43 значений, 39 типов, четырёх PNG и точек запуска. 185 файлов src, 408 относительных связей, циклов нет. Два поиска вернули 1, diff --check и cached --check вернули 0. Файлов тестов 45 → 47. Содержимое исходников совпадает с проверяемой копией. Без изменений в миграциях, конфигурации поставки, зависимостях и Postman.

Этап 9.2. Повторно подтверждены 10 миграций support и 5 ai, отсутствие повторных применений и ROLLBACK в check-boundaries.sql. На Chromium Headless Shell 1255 вновь воспроизвелись исходные сбои session.spec.ts:126 и tickets.spec.ts:57. Дополнительно проверяю те же наборы на Chromium 1255.

<details>
<summary>Публичные имена contracts на исходной и финальной сборках</summary>

**Значения (43)**

`agentPresenceSchema`, `apiErrorCodeSchema`, `apiErrorSchema`, `assistantTicketContextSchema`, `botActionRequestSchema`, `botClaimResponseSchema`, `botCompleteRequestSchema`, `botHandoffReasonSchema`, `botStateSchema`, `categoryListResponseSchema`, `createMessageRequestSchema`, `createTicketRequestSchema`, `draftCitationSchema`, `draftResponseSchema`, `draftSchema`, `kafkaDraftReadySchema`, `kafkaMessageCreatedSchema`, `kafkaTopics`, `loginRequestSchema`, `loginResponseSchema`, `meResponseSchema`, `messageHistoryQuerySchema`, `messageHistoryResponseSchema`, `messageSchema`, `orderListResponseSchema`, `orderToolResultSchema`, `sessionCookieName`, `socketDraftUpdatedSchema`, `socketEvents`, `socketMessageCreatedSchema`, `socketTicketStatusChangedSchema`, `ticketDescriptionMaxLength`, `ticketListQuerySchema`, `ticketListResponseSchema`, `ticketParamsSchema`, `ticketResolutionRequestSchema`, `ticketSchema`, `ticketStatusSchema`, `ticketSubjectMaxLength`, `ticketSubscriptionAckSchema`, `ticketSubscriptionSchema`, `ticketSummarySchema`, `userSchema`.

**Типы (39)**

`AgentPresence`, `ApiError`, `ApiErrorCode`, `AssistantTicketContext`, `BotActionRequest`, `BotClaimResponse`, `BotCompleteRequest`, `BotDecision`, `BotHandoffReason`, `BotState`, `CategoryListResponse`, `CreateMessageRequest`, `CreateTicketRequest`, `Draft`, `DraftCitation`, `DraftResponse`, `KafkaDraftReady`, `KafkaMessageCreated`, `LoginRequest`, `LoginResponse`, `MeResponse`, `Message`, `MessageHistoryQuery`, `MessageHistoryResponse`, `OrderListResponse`, `OrderToolResult`, `SocketDraftUpdated`, `SocketMessageCreated`, `SocketTicketStatusChanged`, `Ticket`, `TicketListQuery`, `TicketListResponse`, `TicketParams`, `TicketResolutionRequest`, `TicketStatus`, `TicketSubscription`, `TicketSubscriptionAck`, `TicketSummary`, `User`.

</details>

Этапы 9.2–9.3. Все группы выполнены последовательно с отдельными данными из шаблона, COMPOSE_PROJECT_NAME=sdref1212final и проверкой принадлежности контейнеров. В полном Chromium 1255 при PLAYWRIGHT_CHANNEL=chromium без изменения тестов обе группы прошли (session 7/7, tickets 4/4). В том же браузере на HEAD session 6/7, tickets 4/4. REST 4/4, events 1/1, AI 4/4, bot 8/8, chat 4/4, release 1/1, сквозной сценарий двух обращений с первой линией 1/1. Production containers passed HTTP smoke checks. Код 0.

### Итоговый отчёт

Контракты разделены по протоколам и предметным областям с одним публичным входом. В API общие операции диалога используют переданный менеджер транзакции. Представление заявки и сохранение проекции черновика вынесены из сервисов. В worker разделены обработчики, хранилища, расчёт времени, HTTP-клиент, знания и модель. Интеграции API загружают worker через `test/worker-runtime.cjs`. В web построение URL отделено от браузерных запросов, черновик и выбор сообщения перенесены в чат, список заявок в сущность, навигация в рабочее пространство, тема и снег в оформление. Обновлены инструкции запуска и карты модулей.

В таблице указано количество успешных тестов и общее количество. Команды пакетов выполнялись через `pnpm --filter @support-desk/<package> run <script>`. Для всех успешных запусков код 0. Пропущенных тестов нет.

| Проверка | HEAD | После рефакторинга |
| --- | --- | --- |
| `pnpm install --frozen-lockfile`, `pnpm -r run build`, `lint`, `typecheck` | 0 у каждой | 0 у каждой |
| `pnpm -r run test` | 209/209 | 212/212 |
| `pnpm -r run test:e2e` | 11/11 | 11/11 |
| Chromium install, запуск браузера | 0 | 0 |
| web `test:browser` | 46/46 | 46/46 |
| `infra:up`, `db:bootstrap`, `migrate` дважды, SQL, сборка web, seed и индексация | 0 у каждой | 0 у каждой |
| web `test:session`, Headless Shell | 6/7, код 1 | 6/7, код 1 и при повторе |
| web `test:tickets`, Headless Shell | 3/4, код 1 | 3/4, код 1, повтор 4/4 |
| web `test:session` и `test:tickets`, полный Chromium | 6/7, код 1 и 4/4 | 7/7 и 4/4 |
| API `test:integration`, `test:events`, `test:ai`, `test:bot` | 4/4, 1/1, 4/4, 7/7 | 4/4, 1/1, 4/4, 8/8 |
| web `test:chat`, `test:release`, отдельная первая линия | 4/4, 1/1, 1/1 | 4/4, 1/1, 1/1 |
| `bash infra/smoke-production.sh` | 0 | 0 |

**Оставшиеся риски.** Штатный набор Headless Shell целиком зелёным не был. В `session.spec.ts:126` навигация при отзыве сессии уничтожает контекст выполнения во время отправки focus. В `tickets.spec.ts:57` одна из кнопок назначения может исчезнуть до завершения обоих кликов. Вспомогательный прогон с синхронизацией двух запросов назначения прошёл, ожидание загрузки страницы перед отзывом сессии сбой focus не устранило. Штатные тесты и таймауты сохранены. Для повторной проверки обоих наборов использован `PLAYWRIGHT_CHANNEL=chromium` с той же версией 159.0.8154.6. Это отдельный успешный прогон, не гарантирующий стабильность CI.

Метрики fixture совпали. Решения о вызове инструментов верны в 14/14 случаях, попадание в первые три результата поиска — 7/8. Сохранились пропуск `payment-without-keywords` и ложное совпадение `unrelated-delivery-word`. Реальные платные модели и внешний релиз не использовались.

Снимки до и после оставлены локально в `docs/check-refactor/sdref1212base-png/` и `docs/check-refactor/sdref1212final-png/`. Сводка журналов инфраструктуры без секретов сохранена в `docs/check-refactor/service-status`. Тестовые Compose-проекты, временные тома и процессы остановлены и удалены. HEAD остался `0c802bb`. Коммитов, push и deploy не было.
