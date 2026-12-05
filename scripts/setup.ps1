<#
.SYNOPSIS
  Idempotent local Windows setup for DeskOps (Backend + Frontend + Prisma + Seed).
  Never overwrites existing .env files or deletes existing database data.
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "`n=== DeskOps Local Windows Setup ===" -ForegroundColor Cyan

# 1. Check Node.js 22+
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  throw "Node.js 22+ is required. Install from https://nodejs.org/"
}
$nodeVersion = (node -v).Trim()
Write-Host "Node.js detected: $nodeVersion" -ForegroundColor Green

# 2. Check local PostgreSQL & Redis reachability (read-only checks)
$pgUp = Test-NetConnection -ComputerName 127.0.0.1 -Port 5432 -InformationLevel Quiet -WarningAction SilentlyContinue
if ($pgUp) {
  Write-Host "PostgreSQL reachable on localhost:5432" -ForegroundColor Green
} else {
  Write-Warning "PostgreSQL is NOT listening on localhost:5432. Start PostgreSQL before running migrations."
}

$redisUp = Test-NetConnection -ComputerName 127.0.0.1 -Port 6379 -InformationLevel Quiet -WarningAction SilentlyContinue
if ($redisUp) {
  Write-Host "Redis reachable on localhost:6379" -ForegroundColor Green
} else {
  Write-Warning "Redis is not listening on localhost:6379 (optional locally; BullMQ worker uses Redis when configured)."
}

# 3. Ensure .env files exist without overwriting existing user credentials
$backendEnv = Join-Path $Root "Backend\.env"
if (-not (Test-Path $backendEnv)) {
  Copy-Item (Join-Path $Root "Backend\.env.example") $backendEnv
  Write-Warning "Created Backend\.env from .env.example. Update DATABASE_URL, JWT_ACCESS_SECRET, and JWT_REFRESH_SECRET before starting."
} else {
  Write-Host "Backend\.env preserved (existing configuration kept)." -ForegroundColor Green
}

$frontendEnv = Join-Path $Root "Frontend\.env"
if (-not (Test-Path $frontendEnv)) {
  Copy-Item (Join-Path $Root "Frontend\.env.example") $frontendEnv
  Write-Host "Created Frontend\.env from .env.example." -ForegroundColor Green
} else {
  Write-Host "Frontend\.env preserved (existing configuration kept)." -ForegroundColor Green
}

# 4. Install dependencies
Write-Host "`nInstalling Backend dependencies..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "Backend")
try {
  npm.cmd install
  npx.cmd prisma generate
  if ($pgUp) {
    Write-Host "Applying additive Prisma migrations..." -ForegroundColor Cyan
    npx.cmd prisma migrate deploy
    Write-Host "Seeding idempotent Haldora Suites sample accounts..." -ForegroundColor Cyan
    npm.cmd run seed
  }
} finally {
  Pop-Location
}

Write-Host "`nInstalling Frontend dependencies..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "Frontend")
try {
  npm.cmd install
} finally {
  Pop-Location
}

Write-Host "`nSetup complete! Run .\scripts\start-dev.ps1 to start DeskOps locally." -ForegroundColor Green
