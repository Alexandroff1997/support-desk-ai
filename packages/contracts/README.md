# @support-desk/contracts

Общие Zod-схемы и типы для API, worker и web. Импортируйте их из [корня пакета](src/index.ts). Схемы проверяют формат данных, [Support API](../../apps/support-api/README.md) — права и допустимость действий.

[HTTP](#сессия-и-справочники) · [Заявки](#заявки-и-сообщения) · [Kafka](#kafka) · [Worker](#внутренний-api-worker) · [Socket.IO](#socketio) · [Разработка](#разработка)

```ts
import { loginRequestSchema, type LoginRequest } from '@support-desk/contracts';

const input: LoginRequest = loginRequestSchema.parse(request.body);
```

## Сессия и справочники

Маршруты доступны напрямую в [API](http://localhost:3001/api/docs). [Прокси Next.js](../../apps/web/README.md#как-запрос-доходит-до-api) пропускает часть из них.

| Маршрут | Запрос | Успешный ответ |
| --- | --- | --- |
| `POST /api/auth/login` | `{ email, password }` | `200`, `{ user }` и cookie `sid` |
| `POST /api/auth/logout` | `sid`, допускается повтор | `204`, cookie очищена |
| `GET /api/me` | Действующая сессия | `200`, `{ user }` |
| `GET /api/categories` | Действующая сессия | `200`, `{ items: [{ id, name }] }` |
| `GET /api/orders` | Сессия клиента | `200`, `{ items: [{ number, createdAt }] }` |

- [Вход](src/session.ts) — email до 254 символов, пароль 1–128 с сохранением пробелов. Лимиты — 10 попыток в минуту на IP, 8 за 15 минут на email.
- Сессия — 24 часа. Cookie `sid` привязана к хосту, имеет `HttpOnly`, `Path=/`, `SameSite=Lax` и в production `Secure`.
- При записи с cookie или `Sec-Fetch-Site` обязателен `Origin`. Любой переданный при записи `Origin` должен входить в `API_ALLOWED_ORIGINS`.

## Заявки и сообщения

Клиент [создаёт заявку](src/tickets.ts) через `POST /api/tickets` с `{ subject, description, categoryId?, orderNumber?, clientRequestId? }` и получает `201` с `Ticket`. После обрезки краевых пробелов тема занимает 1–160 символов, описание и сообщение — 1–4000. Чужой заказ или заявка дают клиенту `404`.

| Список | Клиент | Оператор |
| --- | --- | --- |
| `GET /api/tickets` | Свои заявки | Заявки без бота и с `botState` в `waiting_agent` или `closed` |
| `GET /api/tickets/mine` | Свои заявки | Назначенные ему |
| `GET /api/tickets/queue` | `403` | `open` без назначения и без активного бота |

Фильтр — `status`. Списки возвращают `{ items: TicketSummary[], nextCursor }` от новых к старым по `createdAt` и `id`. Передайте `nextCursor` (UUID последней заявки) как `cursor`. Значение `null` завершает список.

### Действия с одной заявкой

Префикс — `/api/tickets/:ticketId`. Успешный статус — `200`, для нового сообщения — `201`.

| Метод и путь | Действие | Ответ |
| --- | --- | --- |
| `GET` без суффикса | Открыть заявку | `Ticket` с описанием |
| `POST /claim` | Оператор берёт заявку из очереди. При проигранной гонке — `409` | `Ticket` в `in_progress` |
| `POST /resolution` | `{ action }` со значением `answer`, `confirm` или `continue` | Обновлённый `Ticket` |
| `POST /bot-action` | `{ action, messageId? }` по правилам ниже | Обновлённый `Ticket` |
| `POST /close` | Назначенный оператор закрывает заявку | `Ticket` в `closed` |
| `POST /messages` | Владелец или назначенный оператор отправляет `{ clientMessageId, text }` | `201`, `Message` |
| `GET /messages` | История с `beforeSeq` или `afterSeq` и `limit` | `{ items, previousSeq, nextSeq }` |
| `GET /draft` | Только оператор | `{ draft }`, значение `null` при отсутствии актуального черновика |
| `GET /presence` | Присутствие назначенного оператора | `{ agentId, online }` |

**Оператор** через `answer` переводит `in_progress` в `resolved`. У клиента две минуты на `confirm` (закрыть) или `continue` (вернуть тому же оператору). Затем заявка закрывается автоматически, поздний `continue` даёт `409`.

**Бот** ведёт отдельный `botState`. Для решения с `botSolution: true` передайте `botConfirmationMessageId` как `messageId` в `confirm` или `continue`. Для `handoff` идентификатор необязателен. Устаревшее действие даёт `409`, повтор применённого — текущее состояние. Причину и резюме передачи видит только оператор.

### Повторы и история

- При повторе сохраняйте UUID — необязательный `clientRequestId` для заявки, обязательный `clientMessageId` для сообщения того же автора в той же заявке. Без `clientRequestId` создаётся новая заявка.
- Те же данные возвращают исходный объект, изменённые — `409`. После закрытия доступны история и повтор уже принятого сообщения.
- [История](src/messages.ts) идёт по возрастанию `seq` от 1. Без курсора приходит последняя страница. Для предыдущей передайте `previousSeq` в `beforeSeq`, для следующей — `nextSeq` в `afterSeq`. Граница исключается, `null` означает конец. Используйте один курсор. `afterSeq=0` начинает с первого сообщения.
- [limit](src/primitives.ts) для списков и истории — целое 1–100 без пробелов и ведущих нулей, по умолчанию 20.

### Ошибки

[Ответ API](src/errors.ts) имеет форму `{ code, message }`. Для программной обработки используйте `code`.

| HTTP | Код |
| --- | --- |
| `400` | `VALIDATION_ERROR`, `INVALID_CURSOR` |
| `401` | `INVALID_CREDENTIALS` при входе или `UNAUTHENTICATED` для сессии |
| `403`, `404`, `409` | `FORBIDDEN`, `NOT_FOUND`, `CONFLICT` соответственно |
| `429`, прочие `4xx` | `RATE_LIMITED`, `HTTP_ERROR` |
| `500`, `503` | `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE` |

## Kafka

[Оба топика](src/kafka.ts) используют ключ `ticketId` и формат `{ eventId, ticketId, version: 1, occurredAt, payload }`. Идентификаторы — UUID, время — ISO 8601 в UTC. Возможна повторная доставка. Для дедупликации используйте `eventId`.

| Топик | Направление | Поля `payload` |
| --- | --- | --- |
| `support.message.created.v1` | API → worker | `id`, `authorId`, `authorRole`, `text`, `createdAt` |
| `ai.draft.ready.v1` | worker → API | `id`, `sourceMessageId`, `text`, `createdAt`, `citations?`, `triggerSeq?`, `needsHuman?` |

Kafka принимает роли `customer` и `agent`. В истории также есть `bot` и `system`. При передаче оператору API публикует последнее сообщение клиента. [Worker](../../apps/assistant-worker/README.md#откуда-приходят-задания) фиксирует событие и задание одной транзакцией до подтверждения offset.

[Черновик](src/drafts.ts) актуален, пока заявка открыта для диалога, бот не активен и исходное сообщение последнее среди реплик клиента и оператора. `citations` содержит до трёх объектов `{ sourceId, title, excerpt? }` с выдержками до 480 символов. Старые события могут не иметь этого поля.

## Внутренний API worker

Префикс — `/internal/assistant`. Все запросы требуют `Authorization: Bearer <ASSISTANT_API_TOKEN>`. Отправляйте POST без `Origin`. [Схемы запросов и ответов](src/assistant.ts) используют контекст конкретной заявки.

| Маршрут | Запрос и результат |
| --- | --- |
| `GET /tickets/:ticketId/context?sourceMessageId=…` | API определяет `triggerSeq` и возвращает до 30 сообщений с `seq <= triggerSeq` |
| `POST /mcp` | Streamable HTTP с `X-Ticket-Id` и `X-Source-Message-Id`. Инструмент `getOrderStatus` принимает `{ orderNumber }` и возвращает `{ orderNumber, status }` либо `{ code: 'ORDER_NOT_FOUND' }` для чужого или отсутствующего заказа |
| `POST /bot/claim` | `{ job }` с контекстом и арендой или `{ job: null }` |
| `POST /bot/complete` | `{ ticketId, leaseId, decision }`. Ответ `204`. API применяет решение только при действующей аренде |

## Socket.IO

Подключитесь к `/socket.io/` с `sid` и разрешённым `Origin`. Для каждой заявки отправьте [ticket.subscribe](src/socket.ts) с `{ ticketId }`. После проверки доступа сервер вернёт `{ ok: true, ticketId }` или `{ ok: false, error }`.

| Событие | Получатель | Действие |
| --- | --- | --- |
| `message.created` | Подписчики заявки | Добавить `Message` с учётом `seq` |
| `draft.updated` | Подписанные операторы | Проверить актуальность `Draft` |
| `ticket.status_changed` | Подписчики заявки | Перечитать заявку по `ticketId` |
| `ticket.queue_changed` | Операторы | Обновить очередь. Событие без данных |

При переподключении повторите подписку, перечитайте заявку и загрузите историю с `afterSeq`, равным последнему обработанному `seq`. Объедините REST и события по `seq` внутри заявки. Оператор также запрашивает `GET /api/tickets/:ticketId/draft`.

Присутствие обновляется в Redis каждые 15 секунд с TTL 45 секунд. `online: null` означает отсутствие назначения или недоступность Redis.

## Разработка

Обновите [схему](src), [экспорты](src/index.ts) и [тесты](test) на корректные и ошибочные данные. Из корня проверьте пакет и его потребителей.

```bash
pnpm --filter @support-desk/contracts run typecheck
pnpm --filter @support-desk/contracts run test
pnpm -r run typecheck
```

`test` собирает CommonJS и типы в `dist` перед `node --test`. Для отдельной сборки выполните `pnpm --filter @support-desk/contracts run build`.
