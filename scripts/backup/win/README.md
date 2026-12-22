# Windows-native Production backup toolchain

No Docker, no system-wide PostgreSQL install, no admin rights needed. Built because this project's
earlier Linux/bash-oriented backup scripts (`scripts/backup/*.sh`) need `pg_dump`/`psql` via
Docker, which isn't available in this environment -- see `docs/backup-and-restore.md` for that
history.

## How it works

- `lib/pgIntrospect.mjs` -- generates real schema DDL (tables, constraints, indexes, functions, RLS
  policies, migration history) from Postgres's own catalogs, the same information `pg_dump` reads
  internally.
- `lib/pgDump.mjs` -- orchestrates a full backup: schema DDL to `schema.sql`, one real `COPY ...
  TO STDOUT` stream per table to `data/<table>.copy`, and a `manifest.json` (table list, columns,
  row counts, migration history).
- `lib/pgRestore.mjs` -- replays `schema.sql`, then loads each table's data via batched
  parameterized `INSERT` (not `COPY ... FROM STDIN` -- found directly, not assumed: `pg-copy-
  streams`' COPY-FROM protocol does not work against `@electric-sql/pglite-socket`, confirmed with
  the most minimal possible reproduction before concluding it wasn't a bug in this code. INSERT is
  universally compatible with any real wire-protocol Postgres, which is what actually matters
  here), wrapped in `SET session_replication_role = replica` for the whole load so FK order doesn't
  matter.
- `lib/copyCsv.mjs` -- a real Postgres-COPY-CSV-format parser (not a naive line-splitter -- it
  correctly handles a field containing a literal embedded newline, which a plain `.split("\n")`
  would silently corrupt into two rows).

## Tested with synthetic data, not assumed

`test-backup-pipeline.mjs` spins up two separate, disposable, in-process Postgres instances
(`@electric-sql/pglite` + `@electric-sql/pglite-socket` -- a real embedded Postgres, not a mock),
dumps synthetic data from one, restores it into the other, and verifies: row counts, NULL vs.
empty-string distinction, unicode content, an embedded newline surviving intact, foreign-key
integrity, a restored function computing the correct result, and RLS being re-enabled. Run it with
`node test-backup-pipeline.mjs`.

`verify-backup.mjs <backup-dir>` does the same isolated-restore check against a REAL backup
directory, automatically, every time `Run-ProductionBackup.ps1` runs one.

## Running it for real

```powershell
.\Run-ProductionBackup.ps1
```

Prompts locally for the real Production connection string (never through chat) and lets `age`
handle its own passphrase prompt directly (confirmed directly: `age -p` reads the passphrase from
the terminal, not stdin, even when piped -- there's no way to supply it non-interactively, which is
`age`'s own deliberate design, not a limitation of this script). Checks the connection string
references the expected project before doing anything else. Runs the backup, verifies it via an
isolated restore, encrypts with `age`, prints a SHA-256 checksum, and deletes the plaintext copy.

**A real home network commonly can't reach Supabase's direct `db.<ref>.supabase.co` hostname** --
confirmed directly against this one: it's IPv6-only (an AAAA record with no A record), and this
network has no real IPv6 route out (only Windows' own automatic link-local address, not a routable
one). If the direct connection string hangs, use the pooler connection string instead (also from
the Supabase dashboard's Connect page) -- it's dual-stack and works over plain IPv4.
