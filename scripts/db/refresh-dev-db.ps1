# Copies the production `public` schema into a dev database and scrubs it.
# Prod is read from DIRECT_URL in .env.prod (never auto-loaded by Next or Prisma).
# Default target: the local database, DIRECT_URL in .env.
# `-Target preview`: the Supabase dev project (mmw-v2-dev) used by Vercel previews, DIRECT_URL in .env.preview
# (gitignored, written by hand). It refuses any URL that is not the dev project and any URL that is production.
param(
  [ValidateSet('local', 'preview')][string]$Target = 'local',
  [string]$PgBin = "$env:LOCALAPPDATA\pgsql17\pgsql\bin",
  [string]$PgData = "$env:LOCALAPPDATA\pgsql17\data",
  [int]$Port = 5433
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$env:PATH = "$PgBin;$env:PATH"

function Get-EnvValue([string]$file, [string]$key) {
  $line = Get-Content (Join-Path $root $file) | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
  if (-not $line) { throw "$key not found in $file" }
  ($line -replace "^$key=", '').Trim('"')
}

$prodUrl = Get-EnvValue '.env.prod' 'DIRECT_URL'
# Keep in sync with scripts/db/db-projects.mjs
$prodRef = 'klqkextpvzmukkmlceai'
$devRef = 'vjkzulimoxwldqdeyhlk'

if ($Target -eq 'preview') {
  $devUrl = Get-EnvValue '.env.preview' 'DIRECT_URL'
  if ($devUrl -like "*$prodRef*") { throw "Refusing to overwrite production: DIRECT_URL in .env.preview points at the production project" }
  if ($devUrl -notlike "*$devRef*") { throw "Refusing to overwrite an unknown database: DIRECT_URL in .env.preview must point at the dev project ($devRef)" }
} else {
  $devUrl = Get-EnvValue '.env' 'DIRECT_URL'
  if ($devUrl -notmatch '@(localhost|127\.0\.0\.1):') { throw "Refusing to overwrite non-local database: DIRECT_URL in .env must point at localhost" }

  & pg_ctl -D $PgData status *> $null
  if ($LASTEXITCODE -ne 0) { & pg_ctl -D $PgData -l "$PgData\..\postgres.log" -o "-p $Port" -w start }
}

$dumpDir = Join-Path $root '.db-dumps'
New-Item -ItemType Directory -Force $dumpDir | Out-Null
$dump = Join-Path $dumpDir 'prod-public.dump'

Write-Host 'Dumping production...'
& pg_dump $prodUrl --schema=public --no-owner --no-privileges --format=custom --file=$dump
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }

Write-Host "Restoring into the $Target dev database..."
& psql $devUrl -X -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'supabase-roles.sql') -c 'drop schema if exists public cascade;'
if ($LASTEXITCODE -ne 0) { throw 'reset failed' }
# pg_dump --schema=public skips extensions. Production (Supabase) has pg_trgm in the `extensions` schema, so the dumped
# trigram indexes reference extensions.gin_trgm_ops; that schema survives the reset. A fresh Supabase project has the schema
# but not pg_trgm. If pg_trgm already exists in another schema, IF NOT EXISTS leaves it alone.
& psql $devUrl -X -q -v ON_ERROR_STOP=1 -c 'create schema if not exists extensions;' -c 'create extension if not exists pg_trgm with schema extensions;'
if ($LASTEXITCODE -ne 0) { throw 'pg_trgm install failed' }
& pg_restore -d $devUrl --no-owner --no-privileges --exit-on-error $dump
if ($LASTEXITCODE -ne 0) { throw 'pg_restore failed' }

Write-Host 'Scrubbing PII and secrets...'
& psql $devUrl -X -q -v ON_ERROR_STOP=1 -f (Join-Path $PSScriptRoot 'scrub-dev-db.sql')
if ($LASTEXITCODE -ne 0) { throw 'scrub failed' }

Write-Host 'Done.'
