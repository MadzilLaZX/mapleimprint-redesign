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

## Targeted safety review, 2026-12-22 -- real issues found and fixed before any real run

1. **No transactional snapshot across tables.** Each table was dumped as its own separate
   autocommitted query -- fine if nothing else is writing, but DesignProject/QuoteRequest keep
   taking real customer writes during any backup window (checkout is disabled; Studio and quote
   requests are not). Fixed: the entire backup (schema introspection + every table's data) now
   runs inside one `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` transaction, the same
   consistency guarantee real `pg_dump` provides by default.
2. **Function grants were dumped as `--` comments, not real statements.** Restoring would have
   recreated every function with Postgres's default EXECUTE-to-PUBLIC grant -- silently
   reintroducing the exact permission gap this codebase's own migrations (009 onward) each had to
   fix. Fixed: `dumpFunctionGrants` now reads `pg_proc.proacl` directly and emits real
   `revoke ... from public` / `grant execute ... to <role>` statements. Caught a second bug while
   fixing this one: `pg` has no built-in parser for the `aclitem[]` type and returns it as a raw
   Postgres array-literal string, not a JS array -- an unparsed first attempt silently captured
   zero real grants by iterating the string's individual characters instead of its elements.
3. **A third bug, independent of the other two:** wrapping everything in one transaction exposed
   that `dumpMigrationHistory`'s own try/catch (for a target with no `supabase_migrations` schema)
   caught the JS exception but left the underlying Postgres transaction poisoned -- a JS catch
   cannot un-abort a transaction. Fixed with a `SAVEPOINT` scoped to just that one optional,
   allowed-to-fail step.
4. **A real PowerShell syntax bug**, introduced in an earlier edit and never re-validated
   afterward: `$ExpectedProjectRef:<password>` inside a double-quoted string made PowerShell try to
   parse `:<password>` as a drive/scope qualifier, which would have crashed the script on its very
   first interactive prompt. Fixed (`${ExpectedProjectRef}`) and the whole script now gets a fresh
   syntax validation after every edit, not just the first one.
5. **Guaranteed cleanup.** The whole script is now wrapped in a single top-level `try/finally` so
   the plaintext backup directory and any intermediate unencrypted `.tar` are removed on success,
   on a thrown error, or (with documented, honest caveats -- PowerShell's finally-on-Ctrl+C
   behavior has known edge cases around exactly where mid-native-command an interrupt lands) on
   interruption.
6. **The encrypted artifact itself, not just the plaintext intermediate, is now verified.** After
   encrypting, the script offers to immediately decrypt the real `.age` file into a throwaway temp
   folder (using the passphrase you just set) and re-run the isolated restoration test against
   that decrypted copy, before ever deleting the plaintext. This is the one step that still
   requires your own interactive input to actually exercise end-to-end -- `age -p`'s passphrase
   prompt reads directly from the terminal by design (confirmed directly: piping a passphrase into
   it hangs, it never reads from stdin), so this specific round-trip cannot be scripted/automated
   from outside a real interactive session. The underlying packaging mechanism (`tar`) was
   separately verified byte-for-byte correct with synthetic data, including unicode content.
7. **Restore-target hardening.** `runRestore()` now unconditionally refuses to target the known
   Production project reference unless `ALLOW_PRODUCTION_DB_WRITES=i-understand-this-writes-to-
   production` is explicitly set (same escape-hatch convention this codebase already uses
   elsewhere) -- defense in depth on top of the fact that every current caller already only ever
   targets an isolated local PGlite instance by construction.
8. **Credential exposure audited directly, not assumed.** Confirmed empirically that a real `pg`
   connection error (tested with a fake password) never echoes the password back in `.message`,
   `.toString()`, enumerable keys, `JSON.stringify`, or raw `console.error` output, in any
   representation.
9. **Compared against native `pg_dump`.** Real `pg_dump` would have gotten all of #1-3 right by
   construction (decades of battle-testing), which is a genuine point in its favor -- but closing
   those gaps directly in this Node-based tool, which is now proven correct against synthetic data
   end-to-end, avoids trading away the real properties that made this approach worth building in
   the first place (no Docker, no admin-elevating installer). Installing real PostgreSQL client
   tools would require EDB's Windows installer, which always requests administrator elevation
   regardless of which components are selected -- not pursued, since the gaps it would have
   avoided are now closed a different way, at lower cost.
10. **Deliberately not pursued: switching encryption to a generated asymmetric keypair** (which
    would have made the only interactive step the database password, and given a stronger,
    independently-storable recovery key). Abandoned after a `age-keygen` test run produced garbled,
    anomalously long output in this review's own tooling and a separate attempt was correctly
    blocked by a safety check before key material could reach this session's context at all --
    exactly the kind of exposure point 6/7 above exist to prevent, even for a disposable test key.
    The passphrase-based design that remains has a real advantage here: it never requires any key
    material to pass through an AI session's visibility at all, which is the stronger property.

Confirmed again after every fix: `node test-backup-pipeline.mjs` passes in full, including a new
check that a function's restricted grants (one non-default role, not PUBLIC) survive restore
exactly as they were, not reverted to Postgres's default-open grant.
