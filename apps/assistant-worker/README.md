# Assistant worker

Worker обрабатывает события диалогов и строит ответы помощника. Пакет `@support-desk/worker` слушает порт `3002` (`WORKER_PORT`, затем `PORT`); запуск из корня: `pnpm dev:worker`.

## Структура

В [src/modules/assistant-worker](src/modules/assistant-worker) модуль регистрирует восемь провайдеров.

- `inbox/` принимает события Kafka, `drafts/` ведёт задания черновиков и outbox, `bot/` обрабатывает первую линию.
- `execution/` ограничивает время генерации. В `model/` находятся интерфейсы, правила проверки, fixture и клиенты OpenAI и OpenRouter.
- `knowledge/` ищет и индексирует документы, `support/` обращается к API по HTTP и MCP.

Подключение к PostgreSQL и миграции схемы `ai` находятся в `src/platform/`, проверки состояния в `src/modules/health/`.

## Два процесса обработки

**Первая линия.** Worker запрашивает задание у API через внутренний HTTP-маршрут `claim` и возвращает решение через `complete` с идентификатором аренды. Бот может уточнить детали, проверить заказ, предложить решение или передать диалог оператору. Сроки и лимиты задаёт [API](../../README.md#автоматическая-первая-линия).

**Черновики.** Worker читает `support.message.created.v1` из Kafka. В одной транзакции он регистрирует событие в `ai.kafka_inbox` и для нового сообщения клиента создаёт задание в `ai.draft_jobs`. Подтверждение offset следует за коммитом. Уникальные идентификаторы события и сообщения защищают от повторов. Задание арендуется на 30 секунд, допускается до трёх попыток. Только действующая аренда позволяет сохранить результат и запись outbox в одной транзакции. Relay отправляет событие `ai.draft.ready.v1` в Kafka.

Бот ищет только статьи с `customerVisible: true`. Для черновика оператору доступны также внутренние статьи. Запустите `pnpm ai:index` для индексации семи статей fixture или задайте `AI_KNOWLEDGE_FILE` для собственного файла. После смены модели эмбеддингов повторите индексацию.

## Модели и окружение

`AI_MODE` принимает `fixture` (по умолчанию), `openai` или `openrouter`. Для OpenAI задайте `OPENAI_API_KEY`, `AI_OPENAI_MODEL` (по умолчанию `gpt-4.1-mini`) и при необходимости `AI_OPENAI_BASE_URL`. Для OpenRouter задайте `OPENROUTER_API_KEY`, `AI_OPENROUTER_MODEL` (по умолчанию `openai/gpt-4.1-mini`) и `AI_OPENROUTER_EMBEDDING_MODEL` (по умолчанию `openai/text-embedding-3-small`). Worker обращается к API по `ASSISTANT_API_URL` (по умолчанию `http://localhost:3001`); общий `ASSISTANT_API_TOKEN` должен совпадать с API.

Проверки worker доступны на `/health/live` и `/health/ready`. Схемы событий и внутренний API описаны в [contracts](../../packages/contracts/README.md).

## Команды

Выполняйте из корня репозитория:

```sh
pnpm --filter @support-desk/worker run build
pnpm --filter @support-desk/worker run typecheck
pnpm --filter @support-desk/worker run lint
pnpm --filter @support-desk/worker run test
pnpm --filter @support-desk/worker run test:e2e
pnpm --filter @support-desk/worker run migrate
pnpm --filter @support-desk/worker run ai:index
```

Unit и e2e тесты используют Jest. Индексация и миграции требуют соответствующей конфигурации БД и запускаются из собранного `dist`; корневые `pnpm migrate` и `pnpm ai:index` собирают нужные пакеты перед выполнением.
