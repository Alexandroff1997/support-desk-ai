# Web

После [запуска API](../../README.md#локальный-запуск) выполните `pnpm dev:web` из корня и откройте [localhost:3000](http://localhost:3000).

| Пользователь | Страницы |
| --- | --- |
| Гость | `/login` — вход по email и паролю |
| Клиент | `/help` — частые вопросы и две последние заявки, `/tickets` — все свои заявки, `/tickets/new` — новая заявка |
| Оператор | `/desk` — очередь, `/desk?scope=mine` — назначенные заявки |
| Обе роли | `/tickets/[id]` — диалог. Черновики ИИ видит только оператор |

## Поиск и оформление

- На `/help` клавиша `/` переводит фокус в поиск, Enter открывает первый найденный ответ. Сверяйте [ответы](src/widgets/help-home/help-home.tsx) с [правилами поддержки](../assistant-worker/src/modules/assistant-worker/knowledge/index-policies.ts).
- Поиск по теме и номеру заказа охватывает загруженные заявки, фильтр по статусу — все страницы. В очереди видны открытые заявки без назначения. На широком экране справа показана первая найденная заявка.
- В шапке переключаются светлая и тёмная темы, в профиле доступны системная тема и снег. Сервер читает тему из cookie. [Палитры](src/shared/styles/tokens.css) · [Лицензия локального шрифта Onest](public/fonts/LICENSE)

## Работа в диалоге

- Ссылка «К переписке» пропускает список заявок. Escape закрывает меню или черновик. На узком экране меню открывает недавние диалоги, стрелка у темы — весь список.
- Оператор может вставить черновик у курсора, заменить выделение или весь ответ. Сообщение отправляется отдельно.
- Незавершённый ответ и [очередь отправки](src/features/chat/model/ticket-outbox.ts) хранятся в `sessionStorage` для каждой пары «пользователь — заявка». В той же вкладке текст восстанавливается после перезагрузки и при возврате в диалог.

## Как запрос доходит до API

Если адрес [Support API](../support-api/README.md) отличается от `http://127.0.0.1:3001`, экспортируйте `WEB_API_ORIGIN` до сборки и запуска.

- [Серверный клиент](src/shared/api/server-client.ts) передаёт cookie `sid` напрямую в API.
- Локально браузер использует [прокси Next.js](src/app/api/%5B...path%5D/route.ts) для HTTP и [настройки WebSocket](next.config.ts) для Socket.IO.
- В production [Caddy](../../infra/caddy/Caddyfile) направляет API и Socket.IO в `api:3001`, страницы — в `web:3000`.

## Диагностика

- **`404` только на порту 3000** — проверьте, разрешены ли метод и путь в прокси.
- **Пропуски или дубли** — проверьте [загрузку истории](src/features/chat/model/use-ticket-history.ts) с `afterSeq` и повторную отправку с тем же `clientMessageId`.
- **Устаревший черновик** — сверьте [обработку событий](src/features/chat/model/use-ticket-draft.ts) с [правилами Socket.IO](../../packages/contracts/README.md#socketio).

## Проверки

Для Vitest и [Playwright](playwright.config.ts) с [тестовым API](tests/fake-api.mjs) освободите порты 3100 и 3101.

```bash
pnpm --filter @support-desk/contracts run build
pnpm --filter @support-desk/web run test
pnpm --filter @support-desk/web exec playwright install --only-shell chromium
WEB_API_ORIGIN=http://127.0.0.1:3101 pnpm --filter @support-desk/web run build
pnpm --filter @support-desk/web run test:browser
```

[Тесты с настоящим API](playwright.session.config.ts) запускайте на [одноразовом стенде](../../CONTRIBUTING.md#интеграционный-стенд). Начните с `test:session` и `test:tickets`. Для `test:chat` и `test:release` задайте `PLAYWRIGHT_KAFKA_BROKERS`. Перед `test:release` проиндексируйте статьи в режиме `fixture`.

> Перед локальным `test:release` выполните `unset PLAYWRIGHT_RELEASE_ORIGIN`, иначе тест изменит данные указанного стенда.
