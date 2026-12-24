// Generates real schema DDL (tables/columns/constraints/indexes, functions, RLS policies,
// extensions, migration history) by querying Postgres's own catalogs -- the same approach
// pg_dump uses internally, reimplemented here in plain SQL + JS because pg_dump itself isn't
// available on this machine (no Docker, no PostgreSQL client tools installed). Every query here
// is read-only.

/** @param {import('pg').Client} client */
export async function dumpTableDDL(client, schema = "public") {
  const { rows: tables } = await client.query(
    `select table_name from information_schema.tables where table_schema = $1 and table_type = 'BASE TABLE' order by table_name`,
    [schema],
  );

  const statements = [];
  for (const { table_name } of tables) {
    const { rows: cols } = await client.query(
      `select column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length
       from information_schema.columns where table_schema = $1 and table_name = $2 order by ordinal_position`,
      [schema, table_name],
    );
    const colDefs = cols.map((c) => {
      let type = c.data_type === "USER-DEFINED" ? `"${c.udt_name}"` : c.data_type === "ARRAY" ? `${c.udt_name.replace(/^_/, "")}[]` : c.data_type;
      if (c.character_maximum_length) type += `(${c.character_maximum_length})`;
      const notNull = c.is_nullable === "NO" ? " not null" : "";
      const def = c.column_default ? ` default ${c.column_default}` : "";
      return `  "${c.column_name}" ${type}${notNull}${def}`;
    });

    const { rows: pk } = await client.query(
      `select a.attname from pg_index i
       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
       where i.indrelid = $1::regclass and i.indisprimary`,
      [`"${schema}"."${table_name}"`],
    );
    const pkClause = pk.length > 0 ? [`  primary key (${pk.map((r) => `"${r.attname}"`).join(", ")})`] : [];

    const { rows: checks } = await client.query(
      `select conname, pg_get_constraintdef(oid) as def from pg_constraint
       where conrelid = $1::regclass and contype = 'c'`,
      [`"${schema}"."${table_name}"`],
    );
    const checkClauses = checks.map((c) => `  constraint "${c.conname}" ${c.def}`);

    statements.push(`create table "${schema}"."${table_name}" (\n${[...colDefs, ...pkClause, ...checkClauses].join(",\n")}\n);`);
  }

  // Foreign keys separately, after every table exists -- avoids ordering problems between
  // tables that reference each other.
  const { rows: fks } = await client.query(
    `select conrelid::regclass::text as table_name, conname, pg_get_constraintdef(oid) as def
     from pg_constraint where contype = 'f' and connamespace = $1::regnamespace`,
    [schema],
  );
  for (const fk of fks) {
    statements.push(`alter table ${fk.table_name} add constraint "${fk.conname}" ${fk.def};`);
  }

  const { rows: indexes } = await client.query(
    `select indexname, indexdef from pg_indexes where schemaname = $1 and indexname not like '%_pkey'`,
    [schema],
  );
  for (const idx of indexes) statements.push(`${idx.indexdef};`);

  return statements.join("\n\n");
}

/** @param {import('pg').Client} client */
export async function dumpFunctionDDL(client, schema = "public") {
  const { rows } = await client.query(
    `select pg_get_functiondef(p.oid) as def
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = $1 order by p.proname`,
    [schema],
  );
  return rows.map((r) => `${r.def};`).join("\n\n");
}

/** @param {import('pg').Client} client */
export async function dumpFunctionGrants(client, schema = "public") {
  // Real, executable statements -- a prior version of this file only wrote these as `--` comments,
  // which meant a restore recreated every function with Postgres's default EXECUTE-to-PUBLIC
  // grant, silently reintroducing the exact permission gap this codebase's own migrations
  // (009/013/014/016/017/020/021/023/026/027) each had to fix for real, live functions.
  //
  // pg_proc.proacl is the authoritative source (not information_schema.routine_privileges, whose
  // grantee column can't distinguish a function from a same-named overload) -- read directly and
  // turn each ACL entry into a real GRANT. A null proacl means default privileges (owner-only,
  // nothing to PUBLIC) -- same meaning confirmed empirically this round via a live pg_namespace
  // probe -- so those functions need no statement at all, not an empty/no-op one.
  const { rows } = await client.query(
    `select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.proacl
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = $1 and p.proacl is not null order by p.proname`,
    [schema],
  );
  const statements = [];
  for (const fn of rows) {
    const signature = `"${schema}"."${fn.proname}"(${fn.args})`;
    // Explicit, unconditional revoke-from-public FIRST for every function that has any ACL at
    // all, matching this codebase's own migrations' own posture ("revoke explicitly rather than
    // trust it was never granted") -- cheap, and correct even if PUBLIC genuinely has no grant
    // (revoking a privilege that was never granted is a documented no-op in Postgres, not an
    // error), so this is safe to emit once per function regardless of what its real ACL contains.
    statements.push(`revoke all on function ${signature} from public;`);
    // `node-postgres` has no built-in parser for the exotic `aclitem[]` type -- confirmed
    // directly, not assumed (a first version of this code iterated `for (const x of fn.proacl)`
    // assuming an array, which actually iterated individual CHARACTERS of the raw text Postgres
    // array literal `pg` returns instead, silently capturing zero real grants). Parsed here by
    // hand: strip the enclosing {}, split on commas (safe for this exact use -- role names here
    // are plain identifiers, never containing a literal comma), then each aclitem's text form is
    // "grantee=privileges/grantor" (e.g. "service_role=X/postgres"); a blank grantee before the
    // "=" means PUBLIC itself holds a grant (already handled by the revoke above, so skipped here
    // rather than re-granting what was just revoked). "X" is EXECUTE for a function -- the only
    // privilege type that applies to one, so no privilege-letter parsing beyond presence is needed.
    const aclText = fn.proacl.replace(/^\{|\}$/g, "");
    for (const aclitem of aclText.split(",")) {
      const [, grantee] = aclitem.match(/^([^=]*)=/) ?? [];
      if (!grantee) continue;
      statements.push(`grant execute on function ${signature} to "${grantee}";`);
    }
  }
  return statements.join("\n");
}

/** @param {import('pg').Client} client */
export async function dumpRlsPolicies(client, schema = "public") {
  const { rows } = await client.query(
    `select tablename, policyname, roles, cmd, qual, with_check
     from pg_policies where schemaname = $1 order by tablename, policyname`,
    [schema],
  );
  const statements = [];
  for (const p of rows) {
    const using = p.qual ? ` using (${p.qual})` : "";
    const withCheck = p.with_check ? ` with check (${p.with_check})` : "";
    statements.push(
      `create policy "${p.policyname}" on "${schema}"."${p.tablename}" for ${p.cmd} to ${p.roles.replace(/[{}]/g, "")}${using}${withCheck};`,
    );
  }
  return statements.join("\n");
}

/** @param {import('pg').Client} client */
export async function dumpRlsEnabled(client, schema = "public") {
  const { rows } = await client.query(
    `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = $1 and c.relkind = 'r' and c.relrowsecurity = true order by relname`,
    [schema],
  );
  return rows.map((r) => `alter table "${schema}"."${r.relname}" enable row level security;`).join("\n");
}

/** @param {import('pg').Client} client */
export async function dumpMigrationHistory(client) {
  // Wrapped in its own SAVEPOINT, not just a JS try/catch -- found directly, not assumed: when
  // this ran inside the shared backup transaction without one, a missing supabase_migrations
  // schema (true for a non-Supabase target, e.g. this file's own synthetic-data test) left the
  // FAILED statement's error caught here in JS, but the underlying Postgres transaction itself
  // stayed poisoned ("current transaction is aborted") for every query after this one, even
  // though nothing in this function's own return value looked wrong. A JS catch block can
  // recover from an error; it cannot un-abort a Postgres transaction -- only a SAVEPOINT can
  // scope that failure to just this one optional, allowed-to-fail step.
  await client.query("SAVEPOINT before_migration_history");
  try {
    const { rows } = await client.query(`select version, name from supabase_migrations.schema_migrations order by version`);
    await client.query("RELEASE SAVEPOINT before_migration_history");
    return rows;
  } catch {
    // Not a Supabase project, or the schema genuinely doesn't exist -- not fatal. Rolling back to
    // the savepoint (not the whole transaction) discards only this failed statement's effect on
    // transaction state, leaving every query before and after it on the same shared snapshot.
    await client.query("ROLLBACK TO SAVEPOINT before_migration_history");
    return null;
  }
}

/** @param {import('pg').Client} client */
export async function listTables(client, schema = "public") {
  const { rows } = await client.query(
    `select table_name from information_schema.tables where table_schema = $1 and table_type = 'BASE TABLE' order by table_name`,
    [schema],
  );
  return rows.map((r) => r.table_name);
}
