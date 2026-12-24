#!/bin/bash
# env-heal.sh — restore the Supabase .env when the sandbox boot script
# resets it to the SQLite template.
#
# WHY THIS EXISTS: /start.sh (container boot) rewrites .env to
#   DATABASE_URL=file:/home/z/my-project/db/custom.db
# on EVERY container restart/rebuild. This project runs on Supabase
# Postgres, so without a heal every /api/* call 500s (Prisma
# "URL must start with postgresql://"), listings show the 404 view and
# photo banners go blank — the recurring "site is broken" owner report.
#
# This script is wired INTO package.json's dev script, so it runs no
# matter WHO starts the server (dev.sh, `bun run dev`, platform runner).
# Idempotent: a healthy .env is left untouched.

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$PROJECT_DIR/.env"

needs_heal() {
  # Healthy = contains DATABASE_URL starting with postgresql://
  grep -q '^DATABASE_URL="postgresql://' "$ENV_FILE" 2>/dev/null \
    || grep -q '^DATABASE_URL=postgresql://' "$ENV_FILE" 2>/dev/null
  [ $? -ne 0 ]
}

if needs_heal; then
  echo "[ENV-HEAL] .env missing or reset to SQLite template — restoring Supabase config"
  if [ -f "$PROJECT_DIR/.env.supabase" ]; then
    cp "$PROJECT_DIR/.env.supabase" "$ENV_FILE"
    echo "[ENV-HEAL] restored from $PROJECT_DIR/.env.supabase"
  elif [ -f "/home/z/.clp-env-supabase" ]; then
    cp "/home/z/.clp-env-supabase" "$ENV_FILE"
    echo "[ENV-HEAL] restored from /home/z/.clp-env-supabase"
  elif [ -f "/tmp/my-project/.env" ]; then
    cp "/tmp/my-project/.env" "$ENV_FILE"
    echo "[ENV-HEAL] restored from /tmp/my-project/.env (ladder level 3)"
  else
    echo "[ENV-HEAL] ERROR: no canonical copy found (checked .env.supabase, /home/z/.clp-env-supabase, /tmp/my-project/.env). Supabase APIs will fail — restore .env manually."
    exit 1
  fi
else
  echo "[ENV-HEAL] .env OK (Supabase config present)"
fi
