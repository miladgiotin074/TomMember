#!/usr/bin/env bash
set -euo pipefail

if [[ "${TOMMEMBER_INSTALL_FROM_PIPE:-}" != "1" && ! -f "${BASH_SOURCE[0]:-}" ]]; then
  copy="$(mktemp)"
  cat > "$copy"
  chmod 700 "$copy"
  export TOMMEMBER_INSTALL_FROM_PIPE=1
  exec bash "$copy"
fi

REPO_URL="https://github.com/miladgiotin074/TomMember.git"
FALLBACK_ROOT="/opt/tommember"

log() {
  printf '%s\n' "$*"
}

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

if [[ "$(id -u)" -ne 0 ]]; then
  die "Run as root. Example: sudo env BOT_TOKEN='123456:token' PUBLIC_HOST='app.example.com' bash infrastructure/scripts/install-server.sh"
fi

if [[ -z "${BOT_TOKEN:-}" ]]; then
  die "Set BOT_TOKEN to the token from BotFather."
fi

if [[ -z "${PUBLIC_HOST:-}" ]]; then
  die "Set PUBLIC_HOST to the domain name that points at this server."
fi

if [[ ! "$PUBLIC_HOST" =~ ^[A-Za-z0-9.-]+$ || "$PUBLIC_HOST" =~ ^[0-9.]+$ || "$PUBLIC_HOST" != *.* ]]; then
  die "PUBLIC_HOST must be a DNS name such as app.example.com, not an IP address."
fi

if [[ ${#BOT_TOKEN} -lt 20 || ! "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]]; then
  die "BOT_TOKEN does not look like a BotFather token."
fi

if ! command -v apt-get >/dev/null 2>&1; then
  die "This installer supports Debian and Ubuntu."
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git openssl

if ! command -v docker >/dev/null 2>&1; then
  log "Installing Docker."
  curl -fsSL https://get.docker.com | sh
fi

systemctl enable --now docker

if ! docker compose version >/dev/null 2>&1; then
  die "The Docker Compose plugin is not available."
fi

if [[ "${TOMMEMBER_INSTALL_FROM_PIPE:-}" == "1" ]]; then
  ROOT="$FALLBACK_ROOT"
  if [[ ! -f "$ROOT/compose.prod.yml" ]]; then
    git clone "$REPO_URL" "$ROOT"
  fi
elif [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
else
  ROOT="$FALLBACK_ROOT"
  if [[ ! -f "$ROOT/compose.prod.yml" ]]; then
    git clone "$REPO_URL" "$ROOT"
  fi
fi

cd "$ROOT"

if [[ -f .env ]] && grep -q '^NODE_ENV=production$' .env; then
  log "Keeping the existing production .env file."
else
  if [[ -f .env ]]; then
    mv .env .env.pre-install
    log "Moved the previous .env file to .env.pre-install."
  fi
  postgres_password="$(openssl rand -hex 24)"
  auth_secret="$(openssl rand -hex 32)"
  cipher_key="$(openssl rand -hex 32)"
  phone_pepper="$(openssl rand -hex 24)"
  umask 077
  cat > .env <<EOF
NODE_ENV=production
LOG_LEVEL=info
PUBLIC_HOST=${PUBLIC_HOST}
POSTGRES_USER=tommember
POSTGRES_PASSWORD=${postgres_password}
POSTGRES_DB=tommember
DATABASE_URL=postgresql://tommember:${postgres_password}@postgres:5432/tommember?schema=public
REDIS_URL=redis://redis:6379
BACKEND_PORT=4000
WORKER_PORT=4001
BOT_PORT=4002
MINI_APP_ORIGIN=https://${PUBLIC_HOST}
NEXT_PUBLIC_BACKEND_URL=https://${PUBLIC_HOST}
AUTH_TOKEN_SECRET=${auth_secret}
SESSION_CIPHER_KEY=${cipher_key}
PHONE_PEPPER=${phone_pepper}
BOT_ENABLED=true
BOT_TOKEN=${BOT_TOKEN}
SUPER_ADMIN_TELEGRAM_IDS=${SUPER_ADMIN_TELEGRAM_IDS:-}
OPERATOR_NAME=${OPERATOR_NAME:-TomMember}
WORKER_ROLE=infrastructure
WORKER_HEARTBEAT_MS=10000
WORKER_MAX_CONCURRENT_ORDERS=10
WORKER_MAX_CONNECTIONS=1
TG_API_ID=${TG_API_ID:-}
TG_API_HASH=${TG_API_HASH:-}
EOF
  chmod 600 .env
  log "Wrote ${ROOT}/.env. Keep this file private. It is not stored in git."
fi

compose() {
  docker compose -f compose.prod.yml -f compose.server.yml --env-file .env "$@" </dev/null
}

log "Starting the database."
compose up -d postgres redis

log "Applying database migrations."
compose run --rm --no-deps -T backend pnpm --filter @tommember/database migrate:deploy

log "Starting the application."
compose up -d --build

healthy=0
for _ in $(seq 1 36); do
  if compose exec -T backend node -e 'fetch("http://127.0.0.1:4000/health").then(async (response) => { const body = await response.json(); if (body.status !== "ok") process.exit(1); }).catch(() => process.exit(1))'; then
    healthy=1
    break
  fi
  sleep 5
done

if [[ "$healthy" -ne 1 ]]; then
  die "The backend health check did not pass. Run: docker compose -f compose.prod.yml -f compose.server.yml logs backend"
fi

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp
  ufw allow 443/tcp
fi

log "TomMember is running and will restart after a reboot."
log "Point DNS for ${PUBLIC_HOST} at this server, then open https://${PUBLIC_HOST}"
log "In BotFather, set the Mini App URL to https://${PUBLIC_HOST}"
