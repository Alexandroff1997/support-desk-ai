# @support-desk/contracts

Общие строгие Zod-контракты HTTP API, Kafka и Socket.IO для Support Desk AI. Пакет экспортирует CommonJS из `dist`. Публичные TypeScript-типы выводятся из схем через `z.infer`.

```ts
import { loginRequestSchema, type LoginRequest } from '@support-desk/contracts';

const input: LoginRequest = loginRequestSchema.parse(request.body);
```

## HTTP API

| Планируемый маршрут | Запрос | Успешный ответ |
| --- | --- | --- |
| `POST /api/auth/login` | JSON `{ email, password }` | `200` `{ user }` и `Set-Cookie` с `sid` |
| `GET /api/me` | — | `200` `{ user }` |
| `POST /api/tickets` | JSON `{ subject, description }` | `201` `Ticket` |
| `GET /api/tickets` | Query `status?`, `cursor?`, `limit?` | `200` `{ items: TicketSummary[], nextCursor: UUID \| null }` |
| `GET /api/tickets/:ticketId` | — | `200` `Ticket` |
| `POST /api/tickets/:ticketId/messages` | JSON `{ text }` | `201` `Message` |
| `GET /api/tickets/:ticketId/messages` | Query `before?` или `after?`, `limit?` | `200` `{ items: Message[], previousCursor: UUID \| null, nextCursor: UUID \| null }` |
| `GET /api/tickets/:ticketId/draft` | — | `200` `{ draft: Draft \| null }` |

`loginRequestSchema` требует email длиной до 254 символов и пароль длиной 1–128 символов. Пробелы в пароле сохраняются. Тема заявки состоит из 1–160 символов. Описание заявки, текст сообщения и текст черновика состоят из 1–4000 символов. При создании заявки или сообщения пробелы по краям этих полей удаляются перед проверкой длины. Пользователь содержит UUID `id`, `email`, роль `customer` или `agent` и `displayName` длиной 1–120 либо `null`.

У тикета есть UUID `id`, `customerId`, nullable UUID `assigneeId`, тема, статус `open`, `in_progress`, `resolved` или `closed`, а также UTC-времена `createdAt` и `updatedAt`. Полный тикет также содержит `description`. Сообщение содержит UUID `id`, `ticketId`, `authorId`, роль автора, `text` и `createdAt`. Черновик содержит UUID `id`, `ticketId`, `sourceMessageId`, `text` и `createdAt`.

Для списка тикетов `cursor` и `status` необязательны. Тикеты возвращаются от новых к старым по паре `createdAt, id`. `cursor` — UUID последнего тикета предыдущей страницы. При исчерпании списка `nextCursor` равен `null`.

История сообщений возвращается по возрастанию `createdAt, id`. Без курсора выдаётся последняя страница. `before` запрашивает ближайшие сообщения перед указанным UUID, `after` — после него. Параметры взаимоисключающие. `previousCursor` указывает на первое сообщение страницы для следующего запроса `before`, `nextCursor` — на последнее для `after`. На соответствующих концах истории курсоры равны `null`. Обработчик проверяет принадлежность курсора тикету или отфильтрованному списку.

Общий `limit` по умолчанию равен 20. HTTP query принимает десятичные строки от `1` до `100`. При вызове схемы напрямую можно передать целое число из того же диапазона. Пробелы, ведущие нули, дроби и повторяющиеся параметры отклоняются.

Ошибки имеют строгую форму `{ code, message }`.

| HTTP | `code` |
| --- | --- |
| `400` | `VALIDATION_ERROR` или `INVALID_CURSOR` |
| `401` | `INVALID_CREDENTIALS` при неудачном входе, `UNAUTHENTICATED` при отсутствии действующей сессии |
| `403` | `FORBIDDEN` |
| `404` | `NOT_FOUND` |
| `409` | `CONFLICT` |
| `429` | `RATE_LIMITED` |
| `503` | `SERVICE_UNAVAILABLE` |
| `500` | `INTERNAL_ERROR` |
| Прочие `4xx` | `HTTP_ERROR` |

Вход выдаёт cookie `sid` с непрозрачным идентификатором сессии. Атрибуты cookie — `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure` при HTTPS. Cookie привязана к хосту. Остальные маршруты из таблицы требуют действующей сессии.

`customer` создаёт заявки от своего имени и видит свои тикеты. `agent` видит все тикеты. Обе роли могут читать и отправлять сообщения в доступных им тикетах. Только `agent` читает черновики. Чужой тикет для `customer` возвращает `404`, действие вне прав роли — `403`.

## Kafka

События содержат `{ eventId, ticketId, version: 1, occurredAt, payload }`. `eventId` и `ticketId` имеют формат UUID, `occurredAt` — ISO 8601 в UTC с суффиксом `Z`. Ключ записи Kafka — `ticketId`, идентификатор для дедупликации — `eventId`.

| Топик из `kafkaTopics` | Схема | Поля `payload` |
| --- | --- | --- |
| `support.message.created.v1` | `kafkaMessageCreatedSchema` | `id`, `authorId`, `authorRole`, `text`, `createdAt` |
| `ai.draft.ready.v1` | `kafkaDraftReadySchema` | `id`, `sourceMessageId`, `text`, `createdAt` |

## Socket.IO

Имена экспортируются из `socketEvents`. Клиент отправляет `ticket.subscribe` с `{ ticketId }` и получает подтверждение `{ ok: true, ticketId }` либо `{ ok: false, error }`, где `error` имеет общий формат. При handshake сервер проверяет сессию по `sid` и разрешённый `Origin`. При подписке сервер проверяет доступ к тикету. События `message.created` и `draft.updated` содержат полный `Message` и `Draft` соответственно. `draft.updated` получает только `agent` с доступом к этому тикету.

## Разработка

```sh
pnpm --filter @support-desk/contracts build
pnpm --filter @support-desk/contracts typecheck
pnpm --filter @support-desk/contracts test
```

Тесты используют встроенный `node --test` и проверяют собранный пакет из `dist`.
