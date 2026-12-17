# Web

Интерфейс клиента и оператора на Next.js. После [подготовки API](../../README.md#локальный-запуск) выполните `pnpm dev:web` из корня и откройте [localhost:3000](http://localhost:3000). Стартовая страница зависит от сессии.

| Кто | Куда попадает | Доступные действия |
| --- | --- | --- |
| Гость | `/login` | Вход по email и паролю |
| Клиент | `/tickets` | Свои заявки, создание через `/tickets/new` |
| Оператор | `/desk` | Очередь и назначенные заявки в `/desk?scope=mine` |
| Обе роли | `/tickets/[id]` | Диалог и действия по заявке с учётом прав. Черновики видны только оператору |

## Работа в диалоге

- В начале страницы нажмите Tab, затем Enter на ссылке «К переписке», чтобы пропустить недавние заявки. Escape закрывает меню или черновик и возвращает фокус на кнопку открытия.
- На коротком экране описание и блок над полем ответа прокручиваются отдельно. Если вы читаете историю у последнего сообщения, при смене размера окна оно остаётся в поле зрения.
- При пустом ответе «Вставить в ответ» переносит предложение ИИ в поле ввода. В непустом ответе можно вставить черновик у курсора, заменить выделение или весь текст, либо отменить действие. Если для вставки не хватает места, появится предупреждение. Отправка выполняется отдельно.
- Кнопка с монитором включает системную тему. Повторное нажатие закрепляет текущую палитру. На узком экране диалога эта кнопка находится в меню.

## Как запрос доходит до API

| Откуда идёт запрос | Маршрут |
| --- | --- |
| Серверный рендеринг | [HTTP-клиент](src/shared/api/server-client.ts) передаёт cookie `sid` напрямую в API |
| Браузер локально | [Прокси Next.js](src/app/api/%5B...path%5D/route.ts) разрешает только заданные пары метода и пути |
| [Socket.IO](src/entities/session/model/socket-provider.tsx) | WebSocket через прокси из [next.config.ts](next.config.ts) |
| Браузер в production | [Caddy](../../infra/caddy/Caddyfile) направляет API и Socket.IO в `api:3001`, страницы — в `web:3000` |

Перед сборкой и запуском экспортируйте `WEB_API_ORIGIN`, если адрес API отличается от `http://127.0.0.1:3001`.

## Диагностика

- **`404` на 3000 при успешном запросе на 3001.** Проверьте список маршрутов прокси. Например, он разрешает `GET /api/tickets/mine`, но не `GET /api/tickets`.
- **Пропуски после переподключения.** Проверьте подписку и загрузку [истории](src/features/chat/model/use-ticket-history.ts) с `afterSeq`. Нумерация `seq` своя у каждой заявки.
- **Дубли.** [Очередь отправки](src/features/chat/model/ticket-outbox.ts) хранится в `sessionStorage` для пары «автор — заявка». При повторе сохраняйте `clientMessageId`.
- **Устаревший черновик.** Сверьте [объединение REST и событий](src/features/chat/model/use-ticket-draft.ts) с [правилами Socket.IO](../../packages/contracts/README.md#socketio).

## Проверки

Для Vitest и [Playwright](playwright.config.ts) с [тестовым API](tests/fake-api.mjs) освободите порты 3100 и 3101. Запустите проверки из корня проекта.

```bash
pnpm --filter @support-desk/contracts run build
pnpm --filter @support-desk/web run test
pnpm --filter @support-desk/web exec playwright install --only-shell chromium
WEB_API_ORIGIN=http://127.0.0.1:3101 pnpm --filter @support-desk/web run build
pnpm --filter @support-desk/web run test:browser
```

`test:browser` сам запускает standalone-сборку и тестовый API. Для ручного запуска web с тем же `WEB_API_ORIGIN` используйте `pnpm --filter @support-desk/web exec node scripts/start-standalone.mjs`.

Для [проверок с NestJS](playwright.session.config.ts) подготовьте [изолированный стенд](../../CONTRIBUTING.md#интеграционный-стенд) и выполните `pnpm --filter @support-desk/web run <script>`.

| Скрипт | Сценарий |
| --- | --- |
| `test:session` | Вход, выход и доступ по ролям |
| `test:tickets` | Создание и обработка заявки |
| `test:chat` | История, переподключение и повторы с `PLAYWRIGHT_KAFKA_BROKERS` |
| `test:release` | Полный цикл с Kafka и worker в режиме `fixture` на 3102. Нужны `PLAYWRIGHT_KAFKA_BROKERS` и проиндексированные статьи |

> Перед локальным `test:release` выполните `unset PLAYWRIGHT_RELEASE_ORIGIN`. Если адрес задан, Playwright пропустит запуск локальных серверов и изменит данные указанного стенда.
