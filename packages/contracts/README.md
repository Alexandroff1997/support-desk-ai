# @support-desk/contracts

Общие Zod-схемы и типы для API, worker и web. Импортируйте их из [корня пакета](src/index.ts). Схемы проверяют формат данных, а [Support API](../../apps/support-api/README.md) проверяет права и допустимость действий.

```ts
import { loginRequestSchema, type LoginRequest } from '@support-desk/contracts';

const input: LoginRequest = loginRequestSchema.parse(request.body);
```

## Сессия и справочники

[Swagger](http://localhost:3001/api/docs) описывает HTTP-маршруты, параметры и ответы. [Прокси Next.js](../../apps/web/README.md#как-запрос-доходит-до-api) пропускает только разрешённые методы и пути.

- [Вход](src/session.ts) через `POST /api/auth/login` устанавливает cookie `sid` на 24 часа. При записи из браузера нужен разрешённый `Origin`.
- `GET /api/me` возвращает пользователя, `GET /api/categories` — категории, `GET /api/orders` — заказы клиента.

## Заявки и сообщения

Создайте [заявку](src/tickets.ts) через `POST /api/tickets`. В `/api/tickets/mine` клиент видит свои заявки, оператор — назначенные ему. В `/api/tickets/queue` оператор видит открытые заявки без назначения и активного бота. Для следующей страницы передайте `nextCursor` как `cursor`.

### Действия с одной заявкой

Все действия используют префикс `/api/tickets/:ticketId`.

- **Оператор** берёт заявку через `/claim`. После `answer` в `/resolution` клиент может подтвердить решение (`confirm`) или продолжить диалог (`continue`). Без ответа заявка закроется через две минуты.
- **Бот** ведёт отдельный `botState`. Для `confirm` и `continue` в `/bot-action` передайте `botConfirmationMessageId` как `messageId`. Для `handoff` он необязателен. Резюме и причину передачи видит только оператор.

### Повторы и история

- При повторе запроса сохраняйте `clientRequestId` для заявки и `clientMessageId` для сообщения. С тем же ID и данными API вернёт исходный объект, с изменёнными данными — `409`. Без `clientRequestId` появится новая заявка.
- [История сообщений](src/messages.ts) упорядочена по `seq` внутри заявки. Без курсора приходит последняя страница. Для более ранних сообщений передайте `previousSeq` в `beforeSeq`, для новых — `nextSeq` в `afterSeq`. Используйте один курсор за запрос.

### Ошибки

[Ошибки API](src/errors.ts) имеют формат `{ code, message }`. Для программной обработки используйте `code`.

## Kafka

[События](src/kafka.ts) используют ключ `ticketId`. При повторной доставке проверяйте `eventId`.

- `support.message.created.v1` передаёт сообщение из API в [worker](../../apps/assistant-worker/README.md#откуда-приходят-задания). При передаче диалога оператору API публикует последнее сообщение клиента.
- `ai.draft.ready.v1` возвращает [черновик](src/drafts.ts) в API. Он актуален, пока диалог открыт, бот не активен и исходное сообщение остаётся последней репликой клиента или оператора.

## Внутренний API worker

[Запросы worker](src/assistant.ts) используют префикс `/internal/assistant` и токен `ASSISTANT_API_TOKEN`.

- `GET /tickets/:ticketId/context` возвращает до 30 сообщений по `sourceMessageId`. Через `POST /mcp` worker запрашивает статус заказа в контексте заявки.
- `POST /bot/claim` выдаёт задание с `leaseId` или `{ job: null }`. В `POST /bot/complete` верните `ticketId`, `leaseId` и `decision`. При истёкшей аренде API возвращает `204` и игнорирует решение.

## Socket.IO

Подключитесь с `sid` и разрешённым `Origin`. Для каждой заявки отправьте [ticket.subscribe](src/socket.ts) с `{ ticketId }`.

| Событие | Действие |
| --- | --- |
| `message.created` | Добавить сообщение с учётом `seq` |
| `ticket.status_changed` | Перечитать заявку |
| `draft.updated` | Проверить актуальность черновика у оператора |
| `ticket.queue_changed` | Обновить очередь оператора |

После переподключения повторите подписку, перечитайте заявку и запросите историю с `afterSeq`, равным последнему обработанному `seq`. Объединяйте сообщения из REST и Socket.IO по `seq` внутри заявки. Для оператора также обновите черновик через `GET /api/tickets/:ticketId/draft`.

## Разработка

Обновите [схему](src), [экспорты](src/index.ts) и [тесты](test). Из корня запустите проверки пакета и потребителей. Скрипт `test` сам собирает пакет.

```bash
pnpm --filter @support-desk/contracts run typecheck
pnpm --filter @support-desk/contracts run test
pnpm -r run typecheck
```
