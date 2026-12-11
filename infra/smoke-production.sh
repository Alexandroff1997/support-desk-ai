#!/usr/bin/env bash
set -euo pipefail

infra_dir=$(cd -- "$(dirname -- "$0")" && pwd)
project=sd-smoke-$(openssl rand -hex 6)
temp_dir=$(mktemp -d)
env_file=$temp_dir/compose.env
cat > "$env_file" <<EOF
SITE_ADDRESS=http://:80
SITE_ORIGIN=http://127.0.0.1
CADDY_HTTP_PUBLISH=127.0.0.1::80
CADDY_HTTPS_PUBLISH=127.0.0.1::443
CADDY_HTTPS_UDP_PUBLISH=127.0.0.1::443/udp
POSTGRES_DB=support_desk
POSTGRES_USER=support_desk
POSTGRES_PASSWORD=smoke_admin
SUPPORT_RUNTIME_PASSWORD=smoke_api
SUPPORT_MIGRATOR_PASSWORD=smoke_api_migrator
AI_RUNTIME_PASSWORD=smoke_worker
AI_MIGRATOR_PASSWORD=smoke_worker_migrator
API_DATABASE_URL=postgresql://support_runtime:smoke_api@postgres:5432/support_desk
API_MIGRATION_DATABASE_URL=postgresql://support_migrator:smoke_api_migrator@postgres:5432/support_desk
WORKER_DATABASE_URL=postgresql://ai_runtime:smoke_worker@postgres:5432/support_desk
WORKER_MIGRATION_DATABASE_URL=postgresql://ai_migrator:smoke_worker_migrator@postgres:5432/support_desk
ASSISTANT_API_TOKEN=$(openssl rand -hex 32)
AI_MODE=fixture
EOF

compose() {
  docker compose -p "$project" --env-file "$env_file" -f "$infra_dir/compose.prod.yaml" "$@"
}

cleanup() {
  local status=$?
  if (( status != 0 )); then
    compose ps --all >&2 || true
    compose logs --tail 30 >&2 || true
  fi
  compose down --volumes --remove-orphans
  rm -rf -- "$temp_dir"
}
trap cleanup EXIT

if [[ ${1:-} != --no-build ]]; then
  compose build api worker web
fi
compose up --detach --no-build --wait --wait-timeout 300
origin=http://$(compose port caddy 80)

curl --fail --silent --show-error --max-time 10 "$origin/login" > /dev/null
curl --fail --silent --show-error --max-time 10 "$origin/health/ready"
[[ $(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' "$origin/api/internal") == 404 ]]
[[ $(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' "$origin/api/docs") == 404 ]]
curl --fail --silent --show-error --max-time 10 -H 'Origin: http://127.0.0.1' \
  "$origin/socket.io?EIO=4&transport=polling" > /dev/null

printf '%s\n' 'SmokeProvisionOnly123!' | compose exec -T api \
  node dist/provision-user.js ops@example.test agent 'Smoke Agent'
curl --fail --silent --show-error --max-time 10 -D "$temp_dir/login.headers" \
  -H 'Content-Type: application/json' \
  -d '{"email":"ops@example.test","password":"SmokeProvisionOnly123!"}' \
  "$origin/api/auth/login" > /dev/null
grep -Eiq '^set-cookie:.*; secure(;|[[:space:]]|$)' "$temp_dir/login.headers"

printf '%s\n' '[{"sourceId":"smoke-policy","title":"Smoke policy","text":"Example approved policy."}]' \
  > "$temp_dir/policies.json"
compose run --rm --no-deps -e AI_KNOWLEDGE_FILE=/tmp/smoke-policies.json \
  --volume "$temp_dir/policies.json:/tmp/smoke-policies.json:ro" worker-index
[[ $(compose exec -T postgres sh -ec 'exec psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f -' \
  <<< 'SELECT source_id FROM ai.chunks') == smoke-policy ]]

echo 'Production containers passed HTTP smoke checks.'
