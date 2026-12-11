#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$(cd -- "${1:?Usage: deploy.sh /opt/support-desk}" && pwd -P)
release=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
[[ $release == "$root"/releases/* && -r $release/images.env && -r $root/.env.production ]] || {
  echo 'Release bundle or production environment is missing.' >&2
  exit 1
}

exec 9>"$root/.deploy.lock"
flock --exclusive --timeout 60 9
unset API_IMAGE WORKER_IMAGE WEB_IMAGE

compose() {
  docker compose --env-file "$root/.env.production" --env-file "$release/images.env" \
    -f "$release/infra/compose.prod.yaml" "$@"
}

backup_tmp=
cleanup() {
  local status=$?
  if [[ -n $backup_tmp ]]; then
    rm -f -- "$backup_tmp"
  fi
  if (( status != 0 )); then
    compose ps --all >&2 || true
    compose logs --tail 30 postgres-bootstrap api-migrate worker-migrate worker-index caddy >&2 || true
  fi
}
trap cleanup EXIT

compose config --quiet
origin=$(compose config --environment | sed -n 's/^SITE_ORIGIN=//p')
: "${origin:?Set SITE_ORIGIN}"
compose pull --policy missing

postgres_container=$(compose ps --all --quiet postgres)
if [[ -z $postgres_container ]]; then
  compose up --detach --no-build --pull never --wait --wait-timeout 90 postgres
else
  compose start --wait --wait-timeout 90 postgres
fi

mkdir -p -- "$root/backups"
backup_tmp=$(mktemp "$root/backups/.postgres.XXXXXX")
compose exec -T postgres sh -ec 'exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null > "$backup_tmp"
compose exec -T postgres pg_restore --list < "$backup_tmp" > /dev/null
backup="$root/backups/$(date -u +%Y%m%dT%H%M%SZ)-${release##*/}.dump"
mv -- "$backup_tmp" "$backup"
backup_tmp=
printf 'PostgreSQL backup: %s\n' "$backup"

compose up --detach --no-build --pull never --wait --wait-timeout 300
for path in /health/ready /login; do
  curl --fail --silent --show-error --retry 12 --retry-all-errors --retry-delay 5 \
    --max-time 10 --output /dev/null "${origin%/}$path"
done

current=$(readlink "$root/current" || true)
if [[ -n $current && $current != "$release" ]]; then
  ln -sfn -- "$current" "$root/.previous.next"
  mv -Tf -- "$root/.previous.next" "$root/previous"
fi
ln -sfn -- "$release" "$root/.current.next"
mv -Tf -- "$root/.current.next" "$root/current"
printf 'Active release: %s\n' "${release##*/}"
