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
export async function dumpGrants(client, schema = "public") {
  const { rows } = await client.query(
    `select routine_name, grantee, privilege_type from information_schema.routine_privileges
     where routine_schema = $1 and grantee <> 'postgres' order by routine_name, grantee`,
    [schema],
  );
  const statements = [];
  for (const r of rows) statements.push(`-- grant ${r.privilege_type} on function ${r.routine_name} to ${r.grantee};`);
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
  try {
    const { rows } = await client.query(`select version, name from supabase_migrations.schema_migrations order by version`);
    return rows;
  } catch {
    return null; // not a Supabase project, or the schema genuinely doesn't exist -- not fatal.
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
