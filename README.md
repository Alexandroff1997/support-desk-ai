# Support Desk AI

[Запуск и обновление production](PRODUCTION.md)

## OpenRouter при локальном запуске

Укажите в корневом `.env` следующие настройки.

```dotenv
AI_MODE=openrouter
OPENROUTER_API_KEY=your_openrouter_key
AI_OPENROUTER_MODEL=meta/muse-ember-1.1:free
AI_OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b:free
```

Для бесплатного запуска укажите обе модели с суффиксом `:free`. Если опустить эти
настройки, воркер использует платные `openai/gpt-4.1-mini` и
`openai/text-embedding-3-small`. Для другой модели черновиков нужна поддержка
вызова инструментов и ответов по JSON Schema, а модель эмбеддингов должна
возвращать вектор из 256 чисел. После смены модели эмбеддингов переиндексируйте базу знаний.

Остановите воркер, повторно проиндексируйте базу знаний и запустите воркер с новой конфигурацией.

```bash
pnpm ai:index
pnpm dev:worker
```
