# Разработка и проверка изменений

Для установки зависимостей и запуска сервисов следуйте [README](README.md#локальный-запуск). Команды ниже выполняются из корня. Имена пакетов для `pnpm --filter` отличаются от имён каталогов API и worker.

## Проверки перед PR

| Что изменили | Какие проверки выполнить |
| --- | --- |
| Схемы и типы | [Тесты contracts](packages/contracts/README.md#разработка) и проверка типов всех потребителей |
| API, роли, заявки | [Jest и HTTP](apps/support-api/README.md#проверки), затем `test:integration` или `test:bot` по сценарию |
| Kafka, Socket.IO, worker | [Тесты worker](apps/assistant-worker/README.md#проверки), интеграции `test:events` и `test:ai` пакета API |
| Интерфейс и SSR | [Vitest и Playwright](apps/web/README.md#проверки), для сессий и чата — проверки с настоящим API |
| Dockerfile, Compose, выпуск | `bash -n infra/deploy.sh` и `bash infra/smoke-production.sh` на отдельном Docker-стенде |
| Документация | Проверь локальные ссылки, пути и названия скриптов в соответствующих `package.json` |

Для базовой проверки без внешнего стенда выполните первую группу команд из [CI](.github/workflows/ci.yml). Сборка нужна до тестов, поскольку приложения используют скомпилированный `@support-desk/contracts`.

```bash
pnpm -r run build
pnpm -r run lint
pnpm -r run typecheck
pnpm -r run test
pnpm -r run test:e2e
```

`test:e2e` здесь запускает HTTP-тесты NestJS. Браузерные проверки и интеграции с PostgreSQL, Kafka и Redis запускаются отдельно.

## Интеграционный стенд

**Используйте одноразовую БД и отдельные контейнеры.** Задание `database` в [ci.yml](.github/workflows/ci.yml) очищает таблицы между этапами, перезапускает Kafka и Redis и удаляет тестовые тома в конце. Имя Compose отделяет тома, но опубликованные порты остаются фиксированными.

1. В чистой копии с тестовым окружением из [.env.example](.env.example) задайте отдельное имя проекта через `export COMPOSE_PROJECT_NAME=support-desk-ci-local`. Убедитесь, что оно свободно. Выполните `pnpm infra:up`, `pnpm db:bootstrap` и дважды `pnpm migrate`. Повторный запуск не должен применять миграции заново. Проверьте доступ ролей через [check-boundaries.sql](infra/postgres/check-boundaries.sql) по команде из CI.
2. Соберите web с `WEB_API_ORIGIN=http://127.0.0.1:3101`. Подготовьте Chromium и тестовые аккаунты по шагам `database`. Для браузерных тестов нужен стандартный пароль из `seed.ts` на свежей БД.
3. Запускайте группы последовательно с переменными и сбросами данных из того же задания. Сначала web `test:session` и `test:tickets`, затем API `test:integration`, `test:events`, `test:ai`, `test:bot`. Завершите проверками web `test:chat` и `test:release`. Перед последней CI индексирует статьи в режиме `fixture`.

## Ветки и коммиты

Создавайте ветку от `main` в формате `<type>/<short-description>`. Используйте строчные латинские буквы и дефисы, например `fix/worker-retry`.

Сообщения коммитов и заголовок squash-коммита оформляйте по [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

```text
<type>[(<scope>)][!]: <subject>
```

- Выбирайте тип по смыслу изменения, например `feat`, `fix`, `refactor`, `test`, `docs` или `ci`.
- Для одной области укажите `scope`, например `support-api`, `assistant-worker`, `web` или `contracts`. Для нескольких областей опустите его.
- Пишите тему по-английски, начинайте с глагола со строчной буквы, без точки в конце. Несовместимое изменение отметьте `!` или строкой `BREAKING CHANGE:` в конце сообщения.

Проверьте текст до коммита. Для проверки диапазона нужна актуальная ссылка `origin/main`.

```bash
printf '%s\n' 'refactor: reorganize API, worker, web and shared contracts' | pnpm lint:commits
pnpm lint:commits --from origin/main --to HEAD --verbose
```

В PR укажите, как воспроизвести изменение, какие проверки прошли и нужны ли миграции или новые переменные. GitHub Actions проверяет диапазон коммитов PR по [конфигурации Commitlint](commitlint.config.cjs). После слияния в `main` запускается [публикация образов](.github/workflows/production-images.yml).
