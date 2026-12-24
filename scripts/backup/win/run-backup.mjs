// CLI entrypoint for a real backup run. Reads the connection string from the MI_BACKUP_DB_URL
// environment variable -- never a command-line argument, which Windows exposes in full to any
// other process inspecting command lines (Task Manager's "Command line" column, `Get-Process`,
// etc.). An env var scoped to this one child process is ordinary, reasonable protection against
// casual exposure -- it is not vault-grade secret handling, and nothing here claims otherwise.
// The launching PowerShell script clears the variable immediately after this process exits.
import { runBackup } from "./lib/pgDump.mjs";

const connectionString = process.env.MI_BACKUP_DB_URL;
const outDir = process.argv[2];
const expectedHost = process.argv[3]; // optional -- if given, refuses to proceed on a host mismatch.

if (!connectionString) {
  console.error("MI_BACKUP_DB_URL is not set -- refusing to guess a connection target.");
  process.exit(1);
}
if (!outDir) {
  console.error("Usage: MI_BACKUP_DB_URL=... node run-backup.mjs <output-directory> [expected-host-substring]");
  process.exit(1);
}
if (expectedHost) {
  // Two real, both-legitimate Supabase connection string shapes, and the project reference lives
  // in a different part of each: a DIRECT connection (db.<ref>.supabase.co) carries it in the
  // hostname; a POOLER connection (<pooler-host>.pooler.supabase.com) carries it in the username
  // instead (postgres.<ref>). The direct hostname is also IPv6-only (confirmed directly via
  // nslookup against the real hostname -- it resolves to an AAAA record with no A record), which
  // fails outright on an IPv4-only network; the pooler connection is the documented fallback for
  // exactly that case. Checking both fields, not just host, means this refusal check doesn't
  // accidentally block the legitimate pooler alternative.
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    console.error("MI_BACKUP_DB_URL doesn't parse as a URL -- refusing (can't verify the project identity check below).");
    process.exit(1);
  }
  const haystack = `${url.username} ${url.host}`;
  if (!haystack.includes(expectedHost)) {
    console.error(`Neither the host ("${url.host}") nor the username ("${url.username}") contains the expected project reference "${expectedHost}" -- refusing to proceed against what may be the wrong project.`);
    process.exit(1);
  }
  console.log(`[backup] host check passed: connection references expected project "${expectedHost}".`);
}

runBackup({ connectionString, outDir })
  .then((manifest) => {
    console.log(`[backup] done. ${manifest.tables.length} tables, ${Object.values(manifest.rowCounts).reduce((a, b) => a + b, 0)} total rows.`);
    console.log(JSON.stringify(manifest.rowCounts, null, 2));
  })
  .catch((err) => {
    console.error("[backup] FAILED:", err.message);
    process.exitCode = 1;
  });
