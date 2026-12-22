#!/bin/sh
set -e

echo "[api] running database migrations..."
pnpm exec prisma migrate deploy --schema=prisma/schema.prisma

if [ -n "$ADMIN_PASSWORD" ]; then
  if [ "$SEED_ADMIN" = "false" ]; then
    echo "[api] ADMIN_PASSWORD set but SEED_ADMIN=false — skipping auth seed"
  else
    echo "[api] seeding initial auth user..."
    node dist/scripts/seed-auth.js
  fi
else
  echo "[api] ADMIN_PASSWORD not set — skipping auth seed (set it in env to create the initial admin)"
fi

exec node dist/index.js
