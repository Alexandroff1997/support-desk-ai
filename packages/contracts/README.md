# @support-desk/contracts

Общие строгие Zod-контракты HTTP API, Kafka и Socket.IO для Support Desk AI. Пакет экспортирует CommonJS из `dist`. Публичные TypeScript-типы выводятся из схем через `z.infer`.

```ts
import { loginRequestSchema, type LoginRequest } from '@support-desk/contracts';

const input: LoginRequest = loginRequestSchema.parse(request.body);
```

Импортируйте схемы и типы только из `@support-desk/contracts`. Публичный API собран в `src/index.ts`.

| Файлы в `src/` | Назначение |
| --- | --- |
| `primitives.ts`, `errors.ts` | Общие проверки и ошибки |
| `session.ts`, `tickets.ts`, `messages.ts` | Вход, пользователи, заявки и история |
| `drafts.ts`, `assistant.ts` | Черновики, цитаты и внутренние запросы помощника |
| `kafka.ts`, `socket.ts` | Топики, события и уведомления |

## HTTP API

| Маршрут | Запрос | Успешный ответ |
| --- | --- | --- |
| `POST /api/auth/login` | JSON `{ email, password }` | `200` `{ user }` и `Set-Cookie` с `sid` |
| `POST /api/auth/logout` | Cookie `sid` | `204`, сессия отозвана и cookie очищена |
| `GET /api/me` | — | `200` `{ user }` |
| `GET /api/categories` | — | `200` `{ items: [{ id, name }] }` |
| `GET /api/orders` | — | `200` `{ items: [{ number, createdAt }] }` |
| `POST /api/tickets` | JSON `{ subject, description, categoryId?, orderNumber?, clientRequestId? }` | `201` `Ticket` |
| `GET /api/tickets`, `GET /api/tickets/mine`, `GET /api/tickets/queue` | Query `status?`, `cursor?`, `limit?` | `200` `{ items: TicketSummary[], nextCursor: UUID \| null }` |
| `GET /api/tickets/:ticketId` | — | `200` `Ticket` |
| `POST /api/tickets/:ticketId/claim` | — | `200` `Ticket` в статусе `in_progress` |
| `POST /api/tickets/:ticketId/bot-action` | JSON `{ action: 'confirm' \| 'continue', messageId }` или `{ action: 'handoff', messageId? }` | `200` `Ticket` |
| `POST /api/tickets/:ticketId/resolution` | JSON `{ action: 'answer' \| 'confirm' \| 'continue' }` | `200` `Ticket` с обновлённым статусом |
| `POST /api/tickets/:ticketId/close` | — | `200` `Ticket` в статусе `closed` |
| `POST /api/tickets/:ticketId/messages` | JSON `{ clientMessageId, text }` | `201` `Message` |
| `GET /api/tickets/:ticketId/messages` | Query `beforeSeq?` или `afterSeq?`, `limit?` | `200` `{ items: Message[], previousSeq: number \| null, nextSeq: number \| null }` |
| `GET /api/tickets/:ticketId/draft` | Сессия оператора | `200` `{ draft: Draft \| null }` |
| `GET /api/tickets/:ticketId/presence` | Сессия с доступом к заявке | `200` `{ agentId: UUID \| null, online: boolean \| null }` |

`loginRequestSchema` требует email длиной до 254 символов и пароль длиной 1–128 символов. Пробелы в пароле сохраняются. Тема заявки состоит из 1–160 символов. Описание заявки, текст сообщения и текст черновика состоят из 1–4000 символов. При создании заявки или сообщения пробелы по краям этих полей удаляются перед проверкой длины. Пользователь содержит UUID `id`, `email`, роль `customer` или `agent` и `displayName` длиной 1–120 либо `null`.

`clientRequestId` при создании заявки — необязательный UUID намерения клиента. Повтор с тем же UUID и теми же полями возвращает исходную заявку. Если поля изменились, сервер возвращает `409 CONFLICT`. Запрос без UUID создаёт отдельную заявку.

У тикета есть UUID `id`, `customerId`, поля `assigneeId` и `categoryId` формата UUID или `null`, целый `orderNumber` или `null`, тема, статус `open`, `in_progress`, `resolved` или `closed`, а также UTC-времена `createdAt` и `updatedAt`. Полный тикет также содержит `description`. Сообщение содержит UUID `id`, `ticketId`, `authorId`, `clientMessageId`, роль автора, номер `seq`, `text` и `createdAt`. Черновик содержит UUID `id`, `ticketId`, `sourceMessageId`, `text` и `createdAt`.

Для списка тикетов `cursor` и `status` необязательны. Тикеты возвращаются от новых к старым по паре `createdAt, id`. `cursor` — UUID последнего тикета предыдущей страницы. При исчерпании списка `nextCursor` равен `null`.

В `draftSchema` необязательны `citations`, `triggerSeq` и `needsHuman`. Отсутствие `citations` допустимо для старых событий. Если поле задано, это массив до трёх цитат. У `draftCitationSchema` необязателен `excerpt` (до 480 символов). Обязательны `sourceId` и `title`.

`/mine` показывает заявки клиента или назначения оператора. В `/queue` попадают открытые заявки, готовые к назначению оператору. Оператор занимает заявку через `claim` и закрывает только назначенную ему заявку. Неудачная гонка за назначение возвращает `409`.

У заявки бота поле `botState` указывает состояние первой линии. Полный `Ticket`
содержит `botConfirmationMessageId`, пока действует запрос подтверждения.
Быстрые действия клиента отправляют ID этого сообщения. Общая кнопка вызова
оператора отправляет `handoff` без ID. Устаревший запрос получает `409`, а
повтор применённого действия возвращает текущее состояние. Причина и резюме
передачи в `handoff` доступны сессии оператора. У сообщений появились роли
`bot` и `system`. Признак `botSolution: true` отмечает предложения решения.

История возвращается по возрастанию `seq`, начиная с `1`. Без курсора выдаётся последняя страница. `beforeSeq` возвращает ближайшие сообщения со строго меньшим номером, `afterSeq` — со строго большим. `afterSeq=0` читает историю с начала. Параметры взаимоисключающие. `previousSeq` и `nextSeq` равны номеру соответствующего края страницы, если в этом направлении есть ещё данные, иначе `null`.

Назначенный оператор вручную переводит заявку из `in_progress` в `resolved` действием `answer`. Клиент может подтвердить решение действием `confirm` или вернуть заявку в работу тому же оператору действием `continue`. Назначенный оператор может закрыть заявку через `/close`. Через две минуты после перехода в `resolved` заявка без ответа клиента закрывается автоматически. Запрос `continue` после истечения срока возвращает `409`.

`clientMessageId` — UUID, который клиент повторно отправляет при ретрае. Для того же автора и заявки совпадающий ID и текст возвращают исходное сообщение. Другой текст с тем же ID даёт `409`. Закрытая заявка сохраняет историю и допускает повторы ранее принятых сообщений.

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

Вход выдаёт host-only cookie `sid` с непрозрачным идентификатором сессии на 24 часа. Атрибуты cookie — `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure` при HTTPS. Мутации с cookie и браузерные запросы с `Sec-Fetch-Site` требуют `Origin` из `API_ALLOWED_ORIGINS`. Вход ограничен десятью запросами в минуту на IP и восемью за 15 минут на email. Выход можно повторить, защищённые маршруты требуют действующей сессии.

`customer` создаёт заявки от своего имени, привязывает свои заказы и видит свои заявки. `agent` видит все заявки. Писать может клиент-владелец или назначенный оператор, пока заявка открыта. Чужая заявка или заказ для клиента возвращают `404`, действие вне прав роли — `403`.

## Kafka

События содержат `{ eventId, ticketId, version: 1, occurredAt, payload }`. `eventId` и `ticketId` имеют формат UUID, `occurredAt` — ISO 8601 в UTC с суффиксом `Z`. Ключ записи Kafka — `ticketId`, идентификатор для дедупликации — `eventId`.

| Топик из `kafkaTopics` | Схема | Поля `payload` |
| --- | --- | --- |
| `support.message.created.v1` | `kafkaMessageCreatedSchema` | `id`, `authorId`, `authorRole`, `text`, `createdAt` |
| `ai.draft.ready.v1` | `kafkaDraftReadySchema` | `id`, `sourceMessageId`, `text`, `createdAt`, `citations?`, `triggerSeq?`, `needsHuman?` |

API записывает `support.message.created.v1` для диалога с оператором в outbox в транзакции с сообщением. При передаче от бота туда попадает последнее сообщение клиента. Relay отправляет событие в Kafka с ключом `ticketId` и устанавливает `published_at` после подтверждения брокера. Доставка допускает повтор. Worker сохраняет запись inbox и задачу для генерации черновика в одной транзакции, а offset подтверждает после коммита. Для повреждённых событий inbox сохраняет причину отклонения перед подтверждением offset.

Worker создаёт задачу на сообщение клиента, захватывает её на 30 секунд и делает до трёх попыток. Завершение под действующей арендой сохраняет результат, `Draft` и событие в AI outbox в одной транзакции. `citations` содержит до трёх объектов `{ sourceId, title, excerpt? }` из результатов поиска. Пустой массив означает отсутствие цитируемых правил. Поле может отсутствовать у событий, созданных до BE09.

API применяет `ai.draft.ready.v1`, если исходное сообщение остаётся последним сообщением клиента или оператора в открытой заявке. Повторный event ID и устаревшие результаты не меняют проекцию. REST возвращает `{ draft: null }`, пока актуального черновика нет.

## Внутренний API worker

Маршруты принимают `Authorization: Bearer <ASSISTANT_API_TOKEN>`. `GET /internal/assistant/tickets/:ticketId/context?sourceMessageId=…` определяет `triggerSeq` сервером по сообщению заявки и возвращает до 30 сообщений с `seq <= triggerSeq`. `POST /internal/assistant/mcp` принимает Streamable HTTP с заголовками `X-Ticket-Id` и `X-Source-Message-Id`. Аргумент `getOrderStatus` содержит только `orderNumber`. API возвращает `{ orderNumber, status }` либо `{ code: 'ORDER_NOT_FOUND' }` для отсутствующего или чужого заказа.

`POST /internal/assistant/bot/claim` возвращает `{ job }` с контекстом и арендой
или `{ job: null }`. Воркер отправляет `{ ticketId, leaseId, decision }` в
`POST /internal/assistant/bot/complete`. API применяет результат только с
действующей арендой и возвращает `204` при корректном запросе.

## Socket.IO

Имена экспортируются из `socketEvents`. Клиент подключается по стандартному пути `/socket.io/` с cookie `sid` и разрешённым `Origin`. Клиент отправляет `ticket.subscribe` с `{ ticketId }` и получает подтверждение `{ ok: true, ticketId }` либо `{ ok: false, error }`. Сервер проверяет доступ к заявке при каждой подписке. Выход и истечение сессии закрывают её соединения на экземпляре API, который их обслуживает.

События `message.created` и `draft.updated` содержат полный `Message` и `Draft` соответственно. Они отправляются после коммита PostgreSQL. `draft.updated` получают операторы, подписанные на заявку. После переподключения клиент подписывается заново и загружает пропущенные сообщения по REST с последним обработанным `afterSeq`. Совпавшие сообщения из REST и Socket.IO можно сопоставить по `seq`. Оператор может заново загрузить текущий черновик через `GET /api/tickets/:ticketId/draft`.

Событие `ticket.status_changed` передаёт `{ ticketId }` подписчикам заявки после сохранения нового статуса. Получив событие или восстановив подписку, клиент перечитывает заявку через REST. Периодическое обновление служит резервом на случай недоступного соединения.

Событие `ticket.queue_changed` без payload получают операторы после передачи
ботом или назначения заявки. Оно инициирует обновление очереди.

Presence относится к назначенному оператору. Каждое его соединение обновляет запись в Redis раз в 15 секунд с TTL 45 секунд. `online: null` означает отсутствие назначенного оператора или недоступный Redis. История хранится в PostgreSQL и доступна независимо от Redis.

## Разработка

```sh
pnpm --filter @support-desk/contracts build
pnpm --filter @support-desk/contracts typecheck
pnpm --filter @support-desk/contracts test
```

Тесты используют встроенный `node --test` и проверяют собранный пакет из `dist`.
