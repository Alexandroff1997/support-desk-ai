# Развёртывание Support Desk AI

PR запускает CI и проверку production-контейнеров с тестовыми данными. После успешных проверок `main` публикует API, worker и web в GHCR. При включённом CD Actions передаёт на VPS конфигурацию и digest образов по SSH. Caddy обслуживает HTTPS и Socket.IO.

## 1. Подготовить VPS

1. Возьмите Linux VPS с архитектурой `x86_64`. Установите Docker Engine с Compose v2, Bash, curl и `flock` из пакета `util-linux`.
2. Направьте DNS-запись домена на VPS. Разрешите входящий TCP на `22`, `80`, `443` и UDP на `443`. Остальные сервисы используют внутреннюю сеть Compose.
3. Создайте пользователя `deploy`, предоставьте ему доступ к Docker и создайте каталог релизов. Добавьте публичный ключ CI в `~deploy/.ssh/authorized_keys`.

   ```bash
   sudo usermod -aG docker deploy
   sudo install -d -m 0750 -o deploy -g deploy /opt/support-desk
   ```

4. Для приватных образов выполните на VPS под `deploy` команду `docker login ghcr.io -u GITHUB_LOGIN`. В поле пароля введите classic PAT с `read:packages` от аккаунта с доступом к пакетам. [Документация GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)

## 2. Настроить приложение

1. Скопируйте [infra/production.env.example](infra/production.env.example) на VPS в `/opt/support-desk/.env.production`. Установите права `chmod 600` и владельца `deploy`.
2. Укажите домен в `SITE_ADDRESS`, полный адрес с `https://` в `SITE_ORIGIN`. Для каждого из пяти паролей PostgreSQL и для `ASSISTANT_API_TOKEN` сгенерируйте отдельное значение через `openssl rand -hex 32`. Подставьте пароли соответствующих ролей в четыре URL PostgreSQL.
3. Для `AI_MODE=openai` укажите `OPENAI_API_KEY`. Для `AI_MODE=openrouter` укажите `OPENROUTER_API_KEY` и при необходимости `AI_OPENROUTER_MODEL`. Положите рабочие правила поддержки в `/opt/support-desk/knowledge.json` по пути из `AI_KNOWLEDGE_FILE`. Дайте контейнеру право чтения файла, например `chmod 644` внутри закрытого каталога `/opt/support-desk`. В каждом элементе массива укажите уникальный `sourceId` (до 80 символов, допустимы латиница, цифры, `._-`), `title` (до 160) и `text` (до 4000).

   ```json
   [
     {
       "sourceId": "returns",
       "title": "Порядок возврата",
       "text": "Замените этот текст утверждёнными правилами вашей службы поддержки.",
       "customerVisible": true
     }
   ]
   ```

   Укажите `customerVisible: true` только у текстов, утверждённых для отправки клиентам. Остальные статьи доступны при подготовке черновиков для оператора. Для тестового VPS можно использовать `AI_MODE=fixture`, оставив `AI_KNOWLEDGE_FILE` и ключи провайдеров пустыми.

## 3. Настроить GitHub и выпустить релиз

1. В `Settings → Environments` создайте `production` и разрешите деплой из `main`. Добавьте переменные и секреты окружения. [Документация GitHub Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

   | Имя | Тип | Значение |
   | --- | --- | --- |
   | `DEPLOY_HOST` | Variable | SSH-имя или IP VPS |
   | `DEPLOY_USER` | Variable | `deploy` |
   | `DEPLOY_SSH_KEY` | Secret | Приватный ключ CI, соответствующий ключу в `authorized_keys` |
   | `DEPLOY_KNOWN_HOSTS` | Secret | Запись вида `DEPLOY_HOST ssh-ed25519 AAAA…` с публичным ключом хоста, полученным через консоль VPS |

2. Отправьте текущую рабочую ветку командой `git push -u origin HEAD`. Откройте PR и слейте его в `main` после CI. Дождитесь задачи **Publish production images** и проверьте в **Packages** три образа `support-desk-ai-api`, `support-desk-ai-worker` и `support-desk-ai-web`.
3. В `Settings → Secrets and variables → Actions → Variables` создайте переменную **репозитория** `PRODUCTION_ENABLED=true`. В `Actions → CI/CD → Run workflow` запустите `main`. Следующие обновления `main` будут разворачиваться автоматически после CI.

## 4. Создать аккаунты и проверить запуск

Выполните на VPS под пользователем `deploy`. Подставьте рабочий email. Для второго аккаунта повторите команду с ролью `customer`.

```bash
cd /opt/support-desk
compose() {
  docker compose --env-file .env.production --env-file current/images.env \
    -f current/infra/compose.prod.yaml "$@"
}
compose ps
read -rsp 'Password (at least 12 characters): ' account_password
printf '\n'
printf '%s\n' "$account_password" | compose exec -T api \
  node dist/provision-user.js agent@example.com agent 'Support Agent'
unset account_password
```

Откройте `https://ВАШ-ДОМЕН/health/ready` и страницу входа. Войдите под клиентом, создайте обращение и проверьте черновик ответа под оператором. Для диагностики используйте `compose logs --tail 100 api worker web caddy`.

## 5. Обновление и откат

- Перед миграциями деплой сохраняет дамп PostgreSQL в `/opt/support-desk/backups` и проверяет его оглавление. Храните копии вне VPS и проверяйте восстановление на отдельной БД. Сохраняйте каталоги, на которые указывают `current` и `previous`.
- Если новый релиз завершился ошибкой, смотрите логи задачи **Deploy to production**. Для повторного запуска последнего проверенного релиза используйте команду ниже. После успешного обновления подставьте `previous` для возврата на предыдущий релиз.
- Откат контейнеров применяйте при совместимой схеме БД. При несовместимой миграции сначала остановите запись и проверьте восстановление соответствующего дампа в отдельной БД. При восстановлении дампа учитывайте изменения, сделанные после его создания.

```bash
cd /opt/support-desk
bash current/infra/deploy.sh /opt/support-desk
```

## 6. Автоматическая первая линия

Релиз применяет миграции первой линии вместе с остальными миграциями API и
worker. Чтобы включить бота для новых обращений, установите
`AI_FIRST_LINE_ENABLED=true` в production env и пересоздайте API. Убедитесь,
что worker использует тот же `ASSISTANT_API_TOKEN`, выбранная модель поддерживает
Structured Output, а база знаний проиндексирована для текущих эмбеддингов.
Параметры лимитов приведены в [README](README.md#автоматическая-первая-линия).

Для возврата к ручной очереди установите `AI_FIRST_LINE_ENABLED=false` и
пересоздайте API. Активные диалоги бота автоматически перейдут в очередь с
сохранённой историей. После появления диалогов бота сохраняйте версию
приложения, которая читает сообщения ролей `bot` и `system`. Обратная
миграция поддержки сообщений бота блокируется при наличии таких обращений.
