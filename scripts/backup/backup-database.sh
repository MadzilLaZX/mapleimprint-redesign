#!/usr/bin/env bash
# Manual logical backup for a Free-tier Supabase project (no automatic backups exist on this
# plan -- see docs/backup-and-restore.md). Produces three separate files, exactly as Supabase's
# own documentation recommends (roles / schema / data kept apart, not one combined dump), plus an
# optional encrypted archive for off-site storage.
#
# Requires: Supabase CLI (invoked here via `npx supabase`, so no global install needed) and Docker
# running locally -- the CLI runs pg_dump inside a container. Neither is available in the sandbox
# this script was written in; it has NOT been run against a real database end-to-end with the
# actual `supabase`/pg_dump binaries. What HAS been verified: the exact dump flags against
# Supabase's current official docs (fetched live, see docs/backup-and-restore.md), and the
# resulting schema+data restore ORDER/correctness via an equivalent SQL replay against a fresh
# disposable Postgres engine (scripts/backup/test-restore-drill.mjs). Run this for real once, in
# an environment with Docker, before relying on it operationally.
#
# Usage:
#   SUPABASE_DB_URL="postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres" \
#     ./scripts/backup/backup-database.sh --yes-i-am-backing-up-production
#
# The --yes-i-am-backing-up-production flag is a deliberate speed bump, not real security -- its
# only job is to stop this from ever being run by accident (a copy-pasted command, a CI job
# triggered by the wrong workflow). SUPABASE_DB_URL is never logged, echoed, or written to any
# output file by this script.
set -euo pipefail

if [ "${1:-}" != "--yes-i-am-backing-up-production" ]; then
  echo "Refusing to run without the explicit --yes-i-am-backing-up-production flag." >&2
  echo "Usage: SUPABASE_DB_URL=... $0 --yes-i-am-backing-up-production" >&2
  exit 1
fi

if [ -z "${SUPABASE_DB_URL:-}" ]; then
  echo "SUPABASE_DB_URL is not set -- refusing to guess a connection target." >&2
  exit 1
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="backups/${TIMESTAMP}"
mkdir -p "$OUT_DIR"

echo "[backup] writing to ${OUT_DIR}/ (gitignored -- see .gitignore)"

echo "[backup] 1/3 roles..."
npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "${OUT_DIR}/roles.sql" --role-only

echo "[backup] 2/3 schema..."
npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "${OUT_DIR}/schema.sql"

# Excludes Supabase's internal vector-storage bookkeeping tables (not part of this app's own
# schema at all) -- matches the exact flags Supabase's own current docs recommend for a Free-tier
# manual data dump. Storage OBJECTS (actual customer artwork files) are never included in any of
# these three dumps -- only Storage's own metadata tables are -- see backup-storage-objects.mjs.
echo "[backup] 3/3 data..."
npx --yes supabase db dump --db-url "$SUPABASE_DB_URL" -f "${OUT_DIR}/data.sql" --use-copy --data-only \
  -x "storage.buckets_vectors" -x "storage.vector_indexes"

MANIFEST="${OUT_DIR}/MANIFEST.txt"
{
  echo "Maple Imprint database backup"
  echo "Created (UTC): ${TIMESTAMP}"
  echo "Files: roles.sql, schema.sql, data.sql"
  echo "Does NOT include: Storage objects (customer artwork) -- see backup-storage-objects.mjs"
  echo "Does NOT include: Edge Functions, Auth settings, Realtime config, project-level settings"
} > "$MANIFEST"

echo "[backup] done. Files in ${OUT_DIR}/:"
ls -la "$OUT_DIR"

if command -v age >/dev/null 2>&1; then
  if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
    echo "[backup] 'age' is installed but BACKUP_AGE_RECIPIENT is not set -- skipping encryption. Set it to an age public key (age-keygen) to encrypt automatically next time."
  else
    echo "[backup] encrypting with age for recipient ${BACKUP_AGE_RECIPIENT}..."
    tar -C backups -czf - "${TIMESTAMP}" | age -r "$BACKUP_AGE_RECIPIENT" -o "${OUT_DIR}.tar.gz.age"
    echo "[backup] encrypted archive: ${OUT_DIR}.tar.gz.age -- this is the one file safe to copy off-site."
  fi
elif command -v openssl >/dev/null 2>&1; then
  echo "[backup] 'age' not found; falling back to openssl (symmetric, passphrase-based)."
  echo "[backup] you will be prompted for a passphrase -- store it somewhere other than this backup."
  tar -C backups -czf - "${TIMESTAMP}" | openssl enc -aes-256-cbc -pbkdf2 -salt -out "${OUT_DIR}.tar.gz.enc"
  echo "[backup] encrypted archive: ${OUT_DIR}.tar.gz.enc -- this is the one file safe to copy off-site."
  echo "[backup] to decrypt: openssl enc -d -aes-256-cbc -pbkdf2 -in ${OUT_DIR}.tar.gz.enc | tar -xzf -"
else
  echo "[backup] WARNING: neither 'age' nor 'openssl' is available -- the three .sql files above are UNENCRYPTED. Do not copy them off this machine as-is." >&2
fi

echo "[backup] Remember: this backup is only as safe as where you copy it. Local disk is not off-site."
