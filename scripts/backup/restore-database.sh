#!/usr/bin/env bash
# Restores a roles.sql/schema.sql/data.sql set produced by backup-database.sh, in the exact order
# Supabase's own documentation specifies: roles, then schema, then data with triggers disabled
# during the data load (session_replication_role = replica -- stops foreign-key/trigger checks
# from fighting with COPY's own load order, since --use-copy data dumps are not necessarily in
# dependency order). All three run inside ONE transaction (--single-transaction): if anything
# fails partway through, nothing is left half-applied.
#
# This is the one-shot restore for disaster recovery (an empty or new target database) -- it is
# NOT how the outstanding 009-027 migration batch should ever be applied to the real Production
# project. That is a separate, deliberate, reviewed procedure (docs/migration-execution-plan.md).
# Never point this script's TARGET_DB_URL at a database with real data you want to keep: schema.sql
# recreates objects that may already exist there.
#
# Usage:
#   TARGET_DB_URL="postgresql://postgres:<password>@<host>:5432/postgres" \
#     ./scripts/backup/restore-database.sh backups/20261222T120000Z --yes-i-understand-this-overwrites-the-target
set -euo pipefail

BACKUP_DIR="${1:-}"
if [ -z "$BACKUP_DIR" ] || [ "${2:-}" != "--yes-i-understand-this-overwrites-the-target" ]; then
  echo "Usage: TARGET_DB_URL=... $0 <backup-dir> --yes-i-understand-this-overwrites-the-target" >&2
  exit 1
fi

if [ -z "${TARGET_DB_URL:-}" ]; then
  echo "TARGET_DB_URL is not set -- refusing to guess a restore target." >&2
  exit 1
fi

for f in roles.sql schema.sql data.sql; do
  if [ ! -f "${BACKUP_DIR}/${f}" ]; then
    echo "Missing ${BACKUP_DIR}/${f} -- refusing a partial restore." >&2
    exit 1
  fi
done

echo "[restore] restoring ${BACKUP_DIR} -- this will run against the target. Ctrl+C now to abort."
sleep 3

psql \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  --file "${BACKUP_DIR}/roles.sql" \
  --file "${BACKUP_DIR}/schema.sql" \
  --command 'SET session_replication_role = replica' \
  --file "${BACKUP_DIR}/data.sql" \
  --dbname "$TARGET_DB_URL"

echo "[restore] done. Run scripts/backup/verify-restore.sql (via psql or the Supabase SQL editor) against the restored database before trusting it."
