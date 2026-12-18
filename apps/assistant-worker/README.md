# Assistant Worker

Worker готовит черновики для операторов и отвечает клиентам от имени бота. После [подготовки окружения](../../README.md#локальный-запуск) запустите `pnpm dev:worker` из корня и [проверьте чат](../../README.md#как-проверить-работу).

## Откуда приходят задания

Укажите адрес [Support API](../support-api/README.md) в `ASSISTANT_API_URL` и одинаковый `ASSISTANT_API_TOKEN` у обоих сервисов.

- **Черновики.** Настройте `KAFKA_BROKERS` в обоих сервисах. Через [Kafka](../../packages/contracts/README.md#kafka) worker получает сообщения и возвращает черновики.
- **[Первая линия](../support-api/README.md#первая-линия).** Worker запрашивает задание через [внутренний API](../../packages/contracts/README.md#внутренний-api-worker) и возвращает решение с `leaseId`.

Если черновик не появился, проверьте по порядку `ai.kafka_inbox` → `ai.draft_jobs` → `ai.drafts` → `ai.draft_outbox`. [API](../support-api/README.md#обработка-заявки) отбрасывает устаревшие ответы.

## Модели

Задайте `AI_MODE` в корневом `.env` по [примеру](../../.env.example). Локально используйте `fixture` без внешних ключей.

| Режим | Ключ | [Настройки моделей](src/config/env.schema.ts) |
| --- | --- | --- |
| `openai` | `OPENAI_API_KEY` | `AI_OPENAI_MODEL`, `AI_OPENAI_BASE_URL` |
| `openrouter` | `OPENROUTER_API_KEY` | `AI_OPENROUTER_MODEL`, `AI_OPENROUTER_EMBEDDING_MODEL` |

Внешний провайдер может получать статьи и данные диалога. Проверьте тариф и поддержку структурированных ответов, инструментов и эмбеддингов размерности 256.

## База знаний

Локально [индексатор](src/index-knowledge.ts) по умолчанию загружает [демостатьи](src/modules/assistant-worker/knowledge/index-policies.ts). Для своих статей укажите в `AI_KNOWLEDGE_FILE` абсолютный путь к JSON-файлу. В production с внешней моделью файл обязателен.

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

Используйте уникальные `sourceId`. По умолчанию статьи доступны только для черновиков. Для бота укажите `customerVisible: true` и ограничьте текст 3800 символами.

**Передавайте полный набор статей.** Индексатор удаляет отсутствующие статьи из индекса текущей модели. После смены файла или модели эмбеддингов остановите worker, выполните `pnpm ai:index` и снова запустите `pnpm dev:worker`.

## Проверки

```bash
pnpm --filter @support-desk/worker run test
pnpm --filter @support-desk/worker run test:e2e
```

[Интеграции API](../support-api/README.md#проверки) · [Чат с черновиками в test:release](../web/README.md#проверки)
