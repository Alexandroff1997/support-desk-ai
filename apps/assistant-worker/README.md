# Assistant Worker

Сервис готовит черновики для операторов и отвечает клиентам от имени бота. Базу знаний и задания хранит в PostgreSQL (схема `ai`), контекст заявки получает через [Support API](../support-api/README.md).

После [подготовки окружения](../../README.md#локальный-запуск) выполните `pnpm dev:worker` из корня. Порт — `WORKER_PORT` → `PORT` → `3002`. [Готовность](http://localhost:3002/health/ready) подтверждает подключение к БД. Обработку заданий проверяйте [в чате](../../README.md#как-проверить-работу).

## Откуда приходят задания

Проверьте `ASSISTANT_API_URL` (по умолчанию `http://localhost:3001`) и одинаковый `ASSISTANT_API_TOKEN` у обоих сервисов. Без токена worker может принимать события Kafka, но не готовит черновики.

| Сценарий | Настройка | Обмен с API |
| --- | --- | --- |
| Черновик | `KAFKA_BROKERS` у обоих сервисов | [inbox](src/modules/assistant-worker/inbox) принимает сообщение, [drafts](src/modules/assistant-worker/drafts) публикует результат в Kafka |
| [Первая линия](../support-api/README.md#первая-линия) | `AI_FIRST_LINE_ENABLED=true` у API | [bot](src/modules/assistant-worker/bot) запрашивает задание по HTTP и возвращает решение с `leaseId` |

**Нет черновика?** Найдите сообщение клиента в `ai.kafka_inbox`, затем проверьте `ai.draft_jobs` → `ai.drafts` → `ai.draft_outbox`. Аренда задания длится 30 секунд, максимум три попытки. [API](../support-api/README.md#обработка-заявки) отбрасывает устаревшие ответы.

## Модели

Задайте `AI_MODE` в корневом `.env`. Локально выбран `fixture`, в [production-шаблоне](../../infra/production.env.example) — `openai`. В таблице приведены [модели по умолчанию](src/config/env.schema.ts).

| Режим | Ключ | Генерация | Эмбеддинги |
| --- | --- | --- | --- |
| `fixture` | Не нужен | Встроенные правила | `fixture-policy-v1` |
| `openai` | `OPENAI_API_KEY` | `AI_OPENAI_MODEL=gpt-4.1-mini` | `text-embedding-3-small` |
| `openrouter` | `OPENROUTER_API_KEY` | `AI_OPENROUTER_MODEL=openai/gpt-4.1-mini` | `AI_OPENROUTER_EMBEDDING_MODEL=openai/text-embedding-3-small` |

Внешний провайдер может получать статьи и данные диалога. Проверьте тариф, поддержку структурированных ответов, инструментов и эмбеддингов размерности 256. Для совместимого API задайте `AI_OPENAI_BASE_URL`. В OpenRouter обе модели укажите явно, если нужны варианты `:free` из [.env.example](../../.env.example).

## База знаний

1. Остановите worker. Укажите абсолютный путь к JSON в `AI_KNOWLEDGE_FILE`. Без файла локально загружаются [семь демостатей](src/modules/assistant-worker/knowledge/index-policies.ts). В production с внешней моделью файл обязателен.
2. Передайте **полный набор статей**. Индексатор удалит отсутствующие источники из индекса текущей модели эмбеддингов.
3. После смены файла или модели эмбеддингов выполните `pnpm ai:index` из корня. Сверьте число статей и модель в `Indexed … policies with …`, затем выполните `pnpm dev:worker`.

```json
[
  {
    "sourceId": "shipping-times",
    "title": "Сроки доставки",
    "text": "Срок доставки указан в карточке заказа.",
    "customerVisible": true
  }
]
```

[Индексатор](src/index-knowledge.ts) принимает непустой массив. Уникальный `sourceId` — 1–80 символов `[A-Za-z0-9._-]`, `title` — 1–160, `text` — 1–4000. По умолчанию статья используется только для черновиков. Для бота укажите `customerVisible: true` и ограничьте текст 3800 символами.

## Проверки

```bash
pnpm --filter @support-desk/worker run test
pnpm --filter @support-desk/worker run test:e2e
```

Jest проверяет обработчики и HTTP. Для Kafka, PostgreSQL и MCP используйте [интеграции API](../support-api/README.md#проверки), для чата с черновиками — [test:release](../web/README.md#проверки) в режиме `fixture`.
