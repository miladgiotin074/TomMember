#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

backup_dir="${BACKUP_DIR:-/var/backups/tommember}"
mkdir -p "$backup_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
pg_dump --format=custom --file "${backup_dir}/tommember-${stamp}.dump" "$DATABASE_URL"
echo "${backup_dir}/tommember-${stamp}.dump"
