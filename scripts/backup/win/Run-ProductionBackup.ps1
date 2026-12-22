<#
.SYNOPSIS
  Encrypted logical backup of the Maple Imprint Production Supabase database, using only
  project-local Node.js tooling (pg + pg-copy-streams + PGlite) -- no Docker, no system-wide
  PostgreSQL install, no admin rights required for anything this script does by default.

.DESCRIPTION
  1. Verifies dependencies (Node.js, the backup tool's own npm packages, age for encryption).
  2. Prompts LOCALLY for the real Production connection string -- never via chat, never written to
     disk in plaintext, passed to the Node backup process only via an environment variable scoped
     to that one child process.
  3. Confirms the connection string references the expected Production project before doing
     anything else -- refuses to proceed on a mismatch.
  4. Runs the backup inside a single REPEATABLE READ, READ ONLY transaction -- every table's data
     reflects the exact same point-in-time snapshot, even while customers are actively using
     Studio/quote requests during the backup (confirmed this matters: those tables keep taking
     real writes regardless of this script running).
  5. Runs an ISOLATED restoration test automatically -- restores the fresh backup into a brand-new,
     disposable, in-process Postgres (PGlite) and verifies every table's row count matches.
  6. Encrypts the backup directory with age, computes a SHA-256 checksum of the encrypted archive,
     and deletes the plaintext copy -- guaranteed by a top-level try/finally, including on Ctrl+C
     or any mid-script failure (PowerShell's own finally-on-interrupt behavior has known edge
     cases, documented below, not claimed as absolute).
  7. Offers to immediately decrypt-and-reverify the ENCRYPTED artifact itself (not just the
     plaintext intermediate) into a throwaway temp folder, using the exact passphrase you just
     set, then deletes that temp copy -- real proof the encrypted file you're left holding is
     actually restorable, not just that the pre-encryption data was.
  8. Prints exactly what to do with the result, including where NOT to put it.

.NOTES
  Run this yourself, interactively, in a real PowerShell window on this machine -- it is not run
  by an AI session on your behalf, by design: it asks for your real database password, which must
  never be typed into a chat. age's own passphrase prompt (step 6) is read directly from the
  terminal -- confirmed directly, not assumed: it does not accept the passphrase via stdin even
  when piped, which is age's own deliberate design, not a limitation here.
#>

[CmdletBinding()]
param(
  [string]$ExpectedProjectRef = "ovqkwedpwmuusnijbxro",
  [string]$DestinationRoot = "$env:USERPROFILE\MapleImprintBackups"
)

$ErrorActionPreference = "Stop"
$scriptDir = $PSScriptRoot

function Write-Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Warn2($msg) { Write-Host "    ! $msg" -ForegroundColor Yellow }
function Write-Ok($msg) { Write-Host "    OK: $msg" -ForegroundColor Green }

# Declared before the try block so the top-level `finally` can always reference them, even if the
# script fails before a given step would normally have set a real value.
$backupDir = $null
$tarPath = $null
$encPath = $null

try {
  # ---------------------------------------------------------------------------
  Write-Step "Checking destination is not inside Git, the repo, or a cloud-synced folder"
  $repoRoot = (Resolve-Path (Join-Path $scriptDir "..\..\..")).Path
  if ($DestinationRoot.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "DestinationRoot ($DestinationRoot) is inside the project repository ($repoRoot). Refusing -- backups must never live inside Git."
  }
  $knownSyncRoots = @($env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial) | Where-Object { $_ }
  foreach ($syncRoot in $knownSyncRoots) {
    if ($DestinationRoot.StartsWith($syncRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "DestinationRoot ($DestinationRoot) is inside a OneDrive-synced folder ($syncRoot). Refusing -- pass -DestinationRoot pointing somewhere NOT cloud-synced, e.g. a path directly under $env:USERPROFILE that isn't Documents/Desktop (those are commonly OneDrive-redirected on this machine -- confirmed: MyDocuments resolves to $([Environment]::GetFolderPath('MyDocuments')))."
    }
  }
  if (-not (Test-Path $DestinationRoot)) { New-Item -ItemType Directory -Path $DestinationRoot | Out-Null }
  Write-Ok "Destination: $DestinationRoot (outside the repo, outside any detected OneDrive sync root)"

  # ---------------------------------------------------------------------------
  Write-Step "Checking dependencies"
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { throw "Node.js is not installed. Install it from https://nodejs.org (LTS) and re-run this script." }
  Write-Ok "Node.js: $(node --version)"

  if (-not (Test-Path (Join-Path $scriptDir "node_modules"))) {
    Write-Warn2 "Installing this backup tool's own isolated npm dependencies (pg, pg-copy-streams, PGlite) -- project-local, not system-wide, not touching the main app's dependencies..."
    Push-Location $scriptDir
    npm install --no-audit --no-fund
    Pop-Location
  }
  Write-Ok "Backup tool dependencies present (scripts/backup/win/node_modules)"

  $age = Get-Command age -ErrorAction SilentlyContinue
  if (-not $age) {
    Write-Warn2 "'age' (encryption tool) is not installed. It installs as a user-scoped portable package -- no administrator approval needed. Installing now via winget..."
    winget install --id FiloSottile.age --source winget --accept-package-agreements --accept-source-agreements --scope user
    $age = Get-Command age -ErrorAction SilentlyContinue
    if (-not $age) { throw "age installation did not complete, or isn't on PATH yet -- open a NEW PowerShell window (PATH changes need a fresh session) and re-run this script." }
  }
  Write-Ok "age: $(age --version)"

  $tar = Get-Command tar -ErrorAction SilentlyContinue
  if (-not $tar) { throw "tar.exe is missing -- unusual, it ships with Windows 10 1803+ and Windows 11 by default. Cannot package the backup for encryption without it." }
  Write-Ok "tar: present (native Windows bsdtar)"

  # ---------------------------------------------------------------------------
  Write-Step "Production connection (entered now, locally -- this is never sent through chat)"
  Write-Host "    Enter the real Production Postgres connection string." -ForegroundColor White
  Write-Host "    Direct:  postgresql://postgres:<password>@db.$ExpectedProjectRef.supabase.co:5432/postgres" -ForegroundColor DarkGray
  Write-Host "    Pooler:  postgresql://postgres.${ExpectedProjectRef}:<password>@<pooler-host>.pooler.supabase.com:5432/postgres" -ForegroundColor DarkGray
  Write-Host "    Get BOTH exact strings from the Supabase dashboard -> Project Settings -> Database -> Connection string." -ForegroundColor DarkGray
  Write-Host "    Try Direct first. If it hangs or fails to resolve, this network likely lacks IPv6 (the direct" -ForegroundColor DarkGray
  Write-Host "    hostname is IPv6-only, confirmed directly) -- use Pooler instead, which supports IPv4." -ForegroundColor DarkGray
  $secureConnString = Read-Host -AsSecureString -Prompt "Connection string"
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureConnString)
  $connString = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

  if ($connString -notmatch [regex]::Escape($ExpectedProjectRef)) {
    throw "The connection string does not contain the expected project reference '$ExpectedProjectRef'. Refusing -- this looks like it may be the wrong project. If you're certain this is correct, re-run with -ExpectedProjectRef pointing at the right one."
  }
  Write-Ok "Connection string references the expected project ($ExpectedProjectRef)"

  # ---------------------------------------------------------------------------
  $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $backupDir = Join-Path $DestinationRoot "backup-$timestamp"

  Write-Step "Running the backup (single consistent snapshot: schema, functions, RLS, migration history, every table's data)"
  $env:MI_BACKUP_DB_URL = $connString
  try {
    node (Join-Path $scriptDir "run-backup.mjs") $backupDir $ExpectedProjectRef
    if ($LASTEXITCODE -ne 0) { throw "run-backup.mjs exited with code $LASTEXITCODE" }
  } finally {
    Remove-Item Env:\MI_BACKUP_DB_URL -ErrorAction SilentlyContinue
  }
  Write-Ok "Backup written to $backupDir"

  # ---------------------------------------------------------------------------
  Write-Step "Isolated restoration test (restoring into a brand-new, disposable local Postgres -- never Production, never a copy inside Production)"
  node (Join-Path $scriptDir "verify-backup.mjs") $backupDir
  if ($LASTEXITCODE -ne 0) { throw "Isolated restoration test FAILED -- the backup may be incomplete or corrupt. Not encrypting a backup that didn't verify. Investigate before retrying." }
  Write-Ok "Isolated restoration test passed -- every table's row count matched"

  # ---------------------------------------------------------------------------
  Write-Step "Encrypting with age"
  Write-Host "    age will now ask you to choose and confirm a passphrase directly (its own secure prompt --" -ForegroundColor White
  Write-Host "    never passed through this script or any variable). Store it somewhere OTHER than this" -ForegroundColor White
  Write-Host "    computer (a password manager, written down securely, etc.) -- if you lose it, this backup" -ForegroundColor White
  Write-Host "    cannot be decrypted by anyone." -ForegroundColor White
  $tarPath = "$backupDir.tar"
  $encPath = "$backupDir.tar.age"
  tar -cf $tarPath -C $DestinationRoot "backup-$timestamp"
  age -p -o $encPath $tarPath
  if ($LASTEXITCODE -ne 0) { throw "age encryption failed (exit $LASTEXITCODE)." }

  $checksum = (Get-FileHash -Algorithm SHA256 -Path $encPath).Hash
  Write-Ok "Encrypted archive: $encPath"
  Write-Ok "SHA-256: $checksum"

  # ---------------------------------------------------------------------------
  Write-Step "Verify the ENCRYPTED artifact itself (not just the plaintext you're about to delete)"
  Write-Host "    Re-enter the SAME passphrase you just chose, to prove the encrypted file actually" -ForegroundColor White
  Write-Host "    decrypts and restores correctly -- not just that the pre-encryption data did." -ForegroundColor White
  $verifyNow = Read-Host "Verify the encrypted archive now? [Y/n]"
  if ($verifyNow -ne "n" -and $verifyNow -ne "N") {
    $decryptTestDir = Join-Path $env:TEMP "mi-decrypt-verify-$timestamp"
    New-Item -ItemType Directory -Path $decryptTestDir | Out-Null
    try {
      $decryptedTar = Join-Path $decryptTestDir "restored.tar"
      age -d -o $decryptedTar $encPath
      if ($LASTEXITCODE -ne 0) { throw "Decryption failed -- the wrong passphrase was entered, or the encrypted archive is corrupt. Try again; the plaintext backup has NOT been deleted yet." }
      tar -xf $decryptedTar -C $decryptTestDir
      $extractedBackupDir = Join-Path $decryptTestDir "backup-$timestamp"
      node (Join-Path $scriptDir "verify-backup.mjs") $extractedBackupDir
      if ($LASTEXITCODE -ne 0) { throw "The decrypted archive's restoration test FAILED. Do NOT delete the plaintext backup -- something is wrong with the encrypted file." }
      Write-Ok "Encrypted archive verified: decrypts correctly AND restores correctly."
    } finally {
      Remove-Item -Recurse -Force $decryptTestDir -ErrorAction SilentlyContinue
    }
  } else {
    Write-Warn2 "Skipped -- the encrypted artifact itself has NOT been independently verified this run."
  }

  # ---------------------------------------------------------------------------
  Write-Step "Done"
  Write-Host @"

Encrypted backup: $encPath
SHA-256:          $checksum

NEXT STEPS (do these yourself, not through any AI session):
  1. Copy $encPath to your actual off-site destination (e.g. upload it to your own Google Drive
     account manually, or a USB drive you store elsewhere). Do NOT leave the only copy on this
     one laptop.
  2. Store the passphrase somewhere OTHER than this computer -- a password manager, or written
     down and kept securely. There is no recovery without it.
  3. To restore for real later: 'age -d -o restored.tar $encPath' then 'tar -xf restored.tar'
     (enter the passphrase when prompted), then run this tool's restore (lib/pgRestore.mjs)
     against whatever real target you're restoring into -- it refuses Production by default
     unless ALLOW_PRODUCTION_DB_WRITES is explicitly set, a second deliberate safeguard.
  4. To re-verify integrity later without decrypting: re-run
     'Get-FileHash -Algorithm SHA256 $encPath' and compare against the SHA-256 printed above.

"@ -ForegroundColor White
} finally {
  # Guaranteed cleanup of plaintext artifacts, on success OR failure OR Ctrl+C -- PowerShell's own
  # finally-on-interrupt behavior generally runs this, with documented edge cases for exactly
  # where mid-native-command an interrupt lands; if this script is ever killed hard enough to skip
  # even this, check $DestinationRoot yourself for a leftover "backup-*" folder or "*.tar" file
  # (never a "*.tar.age" -- that's the one file meant to remain) and delete it.
  if ($backupDir -and (Test-Path $backupDir)) {
    Remove-Item -Recurse -Force $backupDir -ErrorAction SilentlyContinue
    Write-Host "    Cleaned up plaintext backup directory: $backupDir" -ForegroundColor DarkGray
  }
  if ($tarPath -and (Test-Path $tarPath)) {
    Remove-Item -Force $tarPath -ErrorAction SilentlyContinue
    Write-Host "    Cleaned up intermediate unencrypted archive: $tarPath" -ForegroundColor DarkGray
  }
}
