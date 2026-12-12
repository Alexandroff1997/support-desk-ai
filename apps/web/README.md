# Web

Клиентское приложение Next.js (`@support-desk/web`) по умолчанию запускается на порту `3000`. Команды выполняются из корня: `pnpm dev:web` сначала собирает contracts, затем запускает Next.js.

## Маршруты и слои

В `src/app/` маршрут `/` перенаправляет гостя на `/login`, клиента на `/tickets`, оператора на `/desk`. Клиент создаёт обращение в `/tickets/new`. Диалог доступен по `/tickets/[id]`.

- `widgets/` собирает очередь, рабочее пространство и навигацию.
- `features/` содержит вход, создание заявки, чат с черновиком и оформление.
- `entities/` содержит сессию, данные заявки и общий список заявок. В `shared/` находятся HTTP-клиенты и элементы интерфейса.

В локальном режиме `src/app/api/[...path]/route.ts` пропускает только разрешённые браузерные запросы. SSR обращается к API через `shared/api/server-client.ts`. При сборке и запуске задайте один и тот же `WEB_API_ORIGIN` (по умолчанию `http://127.0.0.1:3001`). Адрес прокси Socket.IO в `next.config.ts` фиксируется при сборке. В production Caddy направляет API и Socket.IO прямо в сервис поддержки.

После сборки запустите standalone из корня командой `pnpm --filter @support-desk/web exec node scripts/start-standalone.mjs`. Скрипт копирует статику и загружает `.next/standalone/apps/web/server.js`.

## Проверки

```sh
pnpm --filter @support-desk/web run build
pnpm --filter @support-desk/web run lint
pnpm --filter @support-desk/web run typecheck
pnpm --filter @support-desk/web run test
pnpm --filter @support-desk/web run test:browser
pnpm --filter @support-desk/web run test:session
pnpm --filter @support-desk/web run test:tickets
pnpm --filter @support-desk/web run test:chat
pnpm --filter @support-desk/web run test:release
```

Vitest выполняет `tests/unit/`. Для Playwright установите Chromium командой `pnpm --filter @support-desk/web exec playwright install --only-shell chromium`.

- `test:browser` использует `playwright.config.ts`, standalone web и fake API для `tests/e2e/`.
- `playwright.session.config.ts` запускает web и API для `test:session`, `test:tickets` и `test:chat`. Используйте одноразовую БД и соберите web с `WEB_API_ORIGIN=http://127.0.0.1:3101`. Для чата и релизной проверки задайте `PLAYWRIGHT_KAFKA_BROKERS` по [образцу CI](../../.github/workflows/ci.yml).
- `test:release` по умолчанию поднимает ещё и worker в режиме fixture. При заданном `PLAYWRIGHT_RELEASE_ORIGIN` тест использует указанный стенд и не запускает локальные серверы.
