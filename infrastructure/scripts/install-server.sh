#!/usr/bin/env bash
# Installs or updates TomMember on a Debian or Ubuntu server with one command:
#
#   curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo bash
#
# The first run asks for the bot token, the domain and the staff Telegram ids
# (or reads BOT_TOKEN, PUBLIC_HOST and SUPER_ADMIN_TELEGRAM_IDS from the
# environment). Every later run pulls the latest code, keeps the existing .env,
# rebuilds the images, applies migrations and restarts what changed.
set -euo pipefail

# Run from a private copy, so pulling new code never edits the script while bash reads it.
if [[ "${TOMMEMBER_INSTALL_COPY:-}" != "1" ]]; then
  copy="$(mktemp)"
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    cat "${BASH_SOURCE[0]}" > "$copy"
    export TOMMEMBER_SCRIPT_ROOT
    TOMMEMBER_SCRIPT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  else
    cat > "$copy"
  fi
  chmod 700 "$copy"
  export TOMMEMBER_INSTALL_COPY=1
  exec bash "$copy" "$@"
fi
# A copy taken from a pipe starts after the block above, so set the options again.
set -euo pipefail
trap 'rm -f "$0"' EXIT

REPO_URL="${TOMMEMBER_REPO_URL:-https://github.com/miladgiotin074/TomMember.git}"
BRANCH="${TOMMEMBER_BRANCH:-main}"
FALLBACK_ROOT="/opt/tommember"

log() {
  printf '\n==> %s\n' "$*"
}

warn() {
  printf 'Warning: %s\n' "$*" >&2
}

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

# Reads one answer from the terminal, also when the script itself arrives through a pipe.
ask() {
  local prompt="$1" answer=""
  if [[ -r /dev/tty ]]; then
    printf '%s' "$prompt" > /dev/tty
    IFS= read -r answer < /dev/tty || true
  fi
  printf '%s' "$answer"
}

env_value() {
  local key="$1"
  [[ -f .env ]] || return 0
  awk -v key="$key" 'index($0, key "=") == 1 { value = substr($0, length(key) + 2) } END { printf "%s", value }' .env
}

# Sets KEY=value in .env, replacing an existing line or appending a new one.
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  KEY="$key" VALUE="$value" awk '
    BEGIN { key = ENVIRON["KEY"]; value = ENVIRON["VALUE"]; done = 0 }
    index($0, key "=") == 1 { if (!done) { print key "=" value; done = 1 }; next }
    { print }
    END { if (!done) print key "=" value }
  ' .env > "$tmp"
  cat "$tmp" > .env
  rm -f "$tmp"
}

if [[ "$(id -u)" -ne 0 ]]; then
  die "Run as root: curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo bash"
fi

if ! command -v apt-get >/dev/null 2>&1; then
  die "This installer supports Debian and Ubuntu."
fi

log "Installing system packages."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl git openssl >/dev/null

if ! command -v docker >/dev/null 2>&1; then
  log "Installing Docker."
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true
docker compose version >/dev/null 2>&1 || die "The Docker Compose plugin is not available."

# Building the Next.js image needs memory; small servers get a swap file once.
memory_kb="$(awk '/MemTotal/ { print $2 }' /proc/meminfo)"
if [[ "${memory_kb:-0}" -lt 2500000 ]] && ! swapon --show --noheadings | grep -q .; then
  log "Adding a 2 GB swap file for the image builds."
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile || warn "Could not enable the swap file."
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Where the code lives: the checkout the script was started from, or /opt/tommember.
if [[ -n "${TOMMEMBER_SCRIPT_ROOT:-}" && -f "${TOMMEMBER_SCRIPT_ROOT}/compose.prod.yml" ]]; then
  ROOT="$TOMMEMBER_SCRIPT_ROOT"
else
  ROOT="$FALLBACK_ROOT"
fi

if [[ ! -f "$ROOT/compose.prod.yml" ]]; then
  log "Downloading TomMember into ${ROOT}."
  git clone --branch "$BRANCH" "$REPO_URL" "$ROOT"
elif [[ -d "$ROOT/.git" && "${TOMMEMBER_SKIP_PULL:-}" != "1" ]]; then
  log "Updating the code in ${ROOT}."
  git -C "$ROOT" fetch --quiet origin "$BRANCH"
  # .env, receipts and the database live outside git or in Docker volumes, so this keeps them.
  git -C "$ROOT" checkout --quiet --force -B "$BRANCH" "origin/$BRANCH"
else
  warn "${ROOT} is not a git checkout; using the files already there."
fi

cd "$ROOT"
log "Code version: $(git log -1 --format='%h %s' 2>/dev/null || echo unknown)"

# Settings: environment first, then the existing .env, then a question.
existing=0
if [[ -f .env ]] && grep -q '^NODE_ENV=production$' .env; then
  existing=1
fi

BOT_TOKEN="${BOT_TOKEN:-$(env_value BOT_TOKEN)}"
PUBLIC_HOST="${PUBLIC_HOST:-$(env_value PUBLIC_HOST)}"
if [[ -z "$BOT_TOKEN" ]]; then
  BOT_TOKEN="$(ask 'Bot token from BotFather: ')"
fi
if [[ -z "$PUBLIC_HOST" ]]; then
  PUBLIC_HOST="$(ask 'Domain that points at this server (e.g. app.example.com): ')"
fi
if [[ "$existing" -eq 0 && -z "${SUPER_ADMIN_TELEGRAM_IDS:-}" ]]; then
  SUPER_ADMIN_TELEGRAM_IDS="$(ask 'Staff Telegram user ids, comma-separated (empty to skip): ')"
fi

PUBLIC_HOST="${PUBLIC_HOST#https://}"
PUBLIC_HOST="${PUBLIC_HOST#http://}"
PUBLIC_HOST="${PUBLIC_HOST%%/*}"
SUPER_ADMIN_TELEGRAM_IDS="${SUPER_ADMIN_TELEGRAM_IDS:-}"
SUPER_ADMIN_TELEGRAM_IDS="${SUPER_ADMIN_TELEGRAM_IDS// /}"

[[ -n "$BOT_TOKEN" ]] || die "Set BOT_TOKEN to the token from BotFather."
[[ -n "$PUBLIC_HOST" ]] || die "Set PUBLIC_HOST to the domain name that points at this server."
if [[ ! "$PUBLIC_HOST" =~ ^[A-Za-z0-9.-]+$ || "$PUBLIC_HOST" =~ ^[0-9.]+$ || "$PUBLIC_HOST" != *.* ]]; then
  die "PUBLIC_HOST must be a DNS name such as app.example.com, not an IP address."
fi
if [[ ${#BOT_TOKEN} -lt 20 || ! "$BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]]; then
  die "BOT_TOKEN does not look like a BotFather token."
fi
if [[ -n "$SUPER_ADMIN_TELEGRAM_IDS" && ! "$SUPER_ADMIN_TELEGRAM_IDS" =~ ^[0-9]+(,[0-9]+)*$ ]]; then
  die "SUPER_ADMIN_TELEGRAM_IDS must be numeric Telegram ids separated by commas."
fi
if [[ "${OPERATOR_NAME:-}" == *$'\n'* ]]; then
  die "OPERATOR_NAME must be one line."
fi

umask 077
if [[ "$existing" -eq 1 ]]; then
  log "Keeping the existing production .env and applying the settings given now."
  cp .env ".env.backup-$(date +%Y%m%d%H%M%S)"
else
  if [[ -f .env ]]; then
    mv .env .env.pre-install
    warn "Moved the previous .env file to .env.pre-install."
  fi
  postgres_password="$(openssl rand -hex 24)"
  cat > .env <<EOF
NODE_ENV=production
LOG_LEVEL=info
PUBLIC_HOST=
POSTGRES_USER=tommember
POSTGRES_PASSWORD=${postgres_password}
POSTGRES_DB=tommember
DATABASE_URL=postgresql://tommember:${postgres_password}@postgres:5432/tommember?schema=public
REDIS_URL=redis://redis:6379
BACKEND_PORT=4000
WORKER_PORT=4001
BOT_PORT=4002
MINI_APP_ORIGIN=
NEXT_PUBLIC_BACKEND_URL=
AUTH_TOKEN_SECRET=$(openssl rand -hex 32)
SESSION_CIPHER_KEY=$(openssl rand -hex 32)
PHONE_PEPPER=$(openssl rand -hex 24)
BOT_ENABLED=true
BOT_TOKEN=
SUPER_ADMIN_TELEGRAM_IDS=
OPERATOR_NAME=TomMember
WORKER_ROLE=infrastructure
WORKER_HEARTBEAT_MS=10000
WORKER_MAX_CONCURRENT_ORDERS=10
WORKER_MAX_CONNECTIONS=1
TG_API_ID=
TG_API_HASH=
EOF
fi

set_env PUBLIC_HOST "$PUBLIC_HOST"
set_env MINI_APP_ORIGIN "https://${PUBLIC_HOST}"
set_env NEXT_PUBLIC_BACKEND_URL "https://${PUBLIC_HOST}"
set_env BOT_ENABLED true
set_env BOT_TOKEN "$BOT_TOKEN"
if [[ -n "$SUPER_ADMIN_TELEGRAM_IDS" || "$existing" -eq 0 ]]; then
  set_env SUPER_ADMIN_TELEGRAM_IDS "$SUPER_ADMIN_TELEGRAM_IDS"
fi
for key in OPERATOR_NAME TG_API_ID TG_API_HASH; do
  if [[ -n "${!key:-}" ]]; then
    set_env "$key" "${!key}"
  fi
done
# Older installs may miss keys that later versions read.
[[ -n "$(env_value PHONE_PEPPER)" ]] || set_env PHONE_PEPPER "$(openssl rand -hex 24)"
[[ -n "$(env_value SESSION_CIPHER_KEY)" ]] || set_env SESSION_CIPHER_KEY "$(openssl rand -hex 32)"
grep -q '^OPERATOR_NAME=' .env || set_env OPERATOR_NAME TomMember
chmod 600 .env

if [[ -z "$(env_value SUPER_ADMIN_TELEGRAM_IDS)" ]]; then
  warn "No staff Telegram ids are set, so nobody can open the staff desk yet."
  warn "Run the installer again with SUPER_ADMIN_TELEGRAM_IDS='123456789' to add them."
fi

compose() {
  docker compose -f compose.prod.yml -f compose.server.yml --env-file .env "$@" </dev/null
}

log "Building the images. The first build takes a few minutes."
compose build

log "Starting PostgreSQL and Redis."
compose up -d --wait postgres redis

log "Applying database migrations."
compose run --rm --no-deps -T backend pnpm --filter @tommember/database migrate:deploy

log "Starting the application."
compose up -d --remove-orphans

log "Waiting for the backend to report healthy."
healthy=0
for _ in $(seq 1 36); do
  if compose exec -T backend node -e 'fetch("http://127.0.0.1:4000/health").then(async (r) => { const b = await r.json(); process.exit(b.status === "ok" ? 0 : 1); }).catch(() => process.exit(1))' >/dev/null 2>&1; then
    healthy=1
    break
  fi
  sleep 5
done
if [[ "$healthy" -ne 1 ]]; then
  compose ps
  die "The backend health check did not pass. See: cd ${ROOT} && docker compose -f compose.prod.yml -f compose.server.yml logs --tail=100 backend"
fi

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

docker image prune -f >/dev/null 2>&1 || true

compose ps

public_ok=0
for _ in $(seq 1 12); do
  if curl -fsS --max-time 10 "https://${PUBLIC_HOST}/health" >/dev/null 2>&1; then
    public_ok=1
    break
  fi
  sleep 5
done

log "TomMember is running and restarts after a reboot."
if [[ "$public_ok" -eq 1 ]]; then
  printf 'Open https://%s or the bot'"'"'s "پنل" button in Telegram.\n' "$PUBLIC_HOST"
else
  warn "https://${PUBLIC_HOST} is not reachable yet. Point its DNS A record at this server; Caddy gets the certificate once it resolves."
fi
printf 'Optional: in BotFather, set the Mini App URL to https://%s\n' "$PUBLIC_HOST"
printf 'To update later, run the same command again.\n'
