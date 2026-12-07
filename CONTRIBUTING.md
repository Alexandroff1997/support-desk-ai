# Вклад в проект

## Сообщения коммитов

Используй Conventional Commits во всём монорепозитории. [Спецификация](https://www.conventionalcommits.org/en/v1.0.0/)

```text
<type>[(<scope>)][!]: <subject>
```

- Выбирай `type` по смыслу изменения. `feat` добавляет возможность, `fix` исправляет ошибку, `refactor` меняет внутреннюю реализацию, `docs` обновляет документацию, `test` меняет тесты, `ci` меняет CI. Стандартный набор также включает `build`, `chore`, `perf`, `revert` и `style`.
- Указывай `scope`, если изменение относится к одной части репозитория. Например, `support-api`, `assistant-worker` или `repo`. Если изменение затрагивает несколько областей, опусти `scope`.
- Пиши `subject` по-английски, начинай с глагола со строчной буквы и опускай точку в конце.
- Отмечай несовместимое изменение через `!` после типа или области либо через `BREAKING CHANGE:` в конце сообщения.

```text
feat(support-api): add ticket search
fix(assistant-worker): retry failed jobs
chore(repo): configure commitlint
feat: scaffold NestJS backend services
```

После `pnpm install` проверь сообщение локально из корня репозитория.

```sh
printf '%s\n' 'feat(support-api): add ticket search' | pnpm lint:commits
```

В GitHub Actions Commitlint проверяет коммиты, которые входят в pull request. Действуют стандартные исключения для служебных сообщений, например автоматически созданных merge-коммитов. Если объединяешь PR через squash merge, используй тот же формат для итогового сообщения. [Конфигурация Commitlint](commitlint.config.cjs)

## Имена веток

Используй формат `<type>/<short-description>`. Название пиши строчными латинскими буквами, слова разделяй дефисами. Например, `feat/nestjs-foundation` или `fix/worker-retry`.
