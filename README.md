# Support Desk AI

Сервис поддержки с очередью заявок, чатом в реальном времени и ИИ-помощником оператора. Клиент создаёт заявку и переписывается с поддержкой. Оператор берёт заявку, проверяет предложенный ответ и его источники, редактирует текст и отправляет его вручную.

![Диалог оператора с ИИ-черновиком и источником в светлой теме](docs/screenshots/desktop-light.png)

[Мобильная версия · 390 px](docs/screenshots/mobile-dark.png) · [Светлая тема · 1280 px](docs/screenshots/desktop-light.png) · [Тёмная тема · 1920 px](docs/screenshots/desktop-dark.png) · [Видео сценария оператора](docs/screenshots/operator-demo.webm)

## Локальный запуск

Нужны Docker Compose, Node.js из `.node-version` и pnpm из `package.json`. Создайте `.env` из `.env.example` и заполните `ASSISTANT_API_TOKEN` результатом `openssl rand -hex 32`. Для демонстрации используйте `AI_MODE=fixture`.

```bash
pnpm install --frozen-lockfile
pnpm infra:up
pnpm db:bootstrap
pnpm migrate
DEMO_SEED=1 pnpm seed
pnpm ai:index
```

В трёх терминалах запустите `pnpm dev:api`, `pnpm dev:worker` и `pnpm dev:web`. Откройте [localhost:3000](http://localhost:3000).

После обновления ветки запускайте `pnpm migrate` перед запуском приложений. Если при создании заявки PostgreSQL сообщает об отсутствии столбца `client_request_id`, примените миграции этой же командой.

| Роль | Локальная демонстрационная учётная запись |
| --- | --- |
| Клиент | `customer1@example.test` |
| Оператор | `agent1@example.test` |

Пароль для обеих учётных записей по умолчанию — `SupportDeskDemo123!`. Откройте две отдельные браузерные сессии. Создайте заявку от клиента, возьмите её в работу от оператора и отправьте от клиента сообщение «Как оформить возврат заказа №1042?». Откройте источник в ИИ-черновике, вставьте ответ, отредактируйте его и отправьте. Закройте заявку во вкладке «Заявка».

## Production

Скопируйте [шаблон окружения](infra/production.env.example) в `.env.production`. Укажите домен, задайте токен и пароли, подставьте их в соответствующие URL. Укажите DNS-запись домена на сервер. Caddy принимает внешний трафик на портах 80 и 443, обслуживает HTTPS и проксирует Next.js, API и Socket.IO на одном origin. PostgreSQL, Redis, Kafka и приложения работают во внутренней сети Compose.

```bash
docker compose --env-file .env.production -f infra/compose.prod.yaml up -d --build --wait
```

Compose подготавливает схемы, применяет миграции и индексирует политики для выбранного режима ИИ. Для реального провайдера задайте `AI_MODE=openai` и `OPENAI_API_KEY`. Локальный seed с демонстрационным паролем рассчитан на development и тестовые стенды.

## Проверки

```bash
pnpm -r run lint
pnpm -r run typecheck
pnpm -r run test
pnpm -r run test:e2e
```

[CI](.github/workflows/ci.yml) запускает интеграционные тесты NestJS и Playwright на настоящих PostgreSQL, Redis, Kafka и fixture worker. Релизный сценарий проверяет standalone-сборку, доступность обеих тем и полный путь заявки в двух браузерных сессиях.
