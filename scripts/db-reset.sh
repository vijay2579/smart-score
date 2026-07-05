#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

echo "==> Ensuring local Supabase is running"
if command -v supabase >/dev/null 2>&1; then
  supabase start
else
  echo "supabase CLI not found; assuming Postgres is already running on 54322"
fi

echo "==> Applying schema (01_schema.sql)"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/schema/01_schema.sql"

echo "==> Applying permissions (02_permissions.sql)"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/schema/02_permissions.sql"

echo "==> Applying seed (seed.sql)"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/seed.sql"

echo "==> Database ready at $DB_URL"
