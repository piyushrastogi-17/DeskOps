<#
.SYNOPSIS
  Starts DeskOps Backend (http://localhost:5000) and Frontend (http://localhost:5173)
  in separate PowerShell windows after verifying prerequisites and port conflicts.
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "`n=== Starting DeskOps Local Development Environment ===" -ForegroundColor Cyan

# Check for conflicting Docker backend container on port 5000
$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if ($dockerCmd) {
  $runningDockerBackend = docker ps --filter "name=deskops-backend" --format "{{.Names}}" 2>$null
  if ($runningDockerBackend) {
    Write-Warning "Docker container 'deskops-backend' is running on port 5000 and will conflict with local Backend CORS."
    Write-Host "Run 'docker stop deskops-backend deskops-frontend' first, or use http://localhost:3000 for the Docker stack." -ForegroundColor Yellow
  }
}

$pgUp = Test-NetConnection -ComputerName 127.0.0.1 -Port 5432 -InformationLevel Quiet -WarningAction SilentlyContinue
if (-not $pgUp) {
  Write-Warning "PostgreSQL does not appear to be listening on localhost:5432. Check your local PostgreSQL service or DATABASE_URL."
}

$backendListening = Test-NetConnection -ComputerName 127.0.0.1 -Port 5000 -InformationLevel Quiet -WarningAction SilentlyContinue
if ($backendListening) {
  Write-Host "Backend already listening on http://localhost:5000" -ForegroundColor Yellow
} else {
  Write-Host "Launching Backend dev server (http://localhost:5000)..." -ForegroundColor Green
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\Backend'; npm.cmd run dev"
}

$frontendListening = Test-NetConnection -ComputerName 127.0.0.1 -Port 5173 -InformationLevel Quiet -WarningAction SilentlyContinue
if ($frontendListening) {
  Write-Host "Frontend already listening on http://localhost:5173" -ForegroundColor Yellow
} else {
  Write-Host "Launching Frontend dev server (http://localhost:5173)..." -ForegroundColor Green
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\Frontend'; npm.cmd run dev"
}

Write-Host "`nLocal URLs:" -ForegroundColor Cyan
Write-Host "  Frontend : http://localhost:5173"
Write-Host "  Backend  : http://localhost:5000"
Write-Host "  API Docs : http://localhost:5000/docs"
Write-Host "  Health   : http://localhost:5000/health"
Write-Host "  Ready    : http://localhost:5000/ready"
Write-Host "`nRun .\scripts\check-health.ps1 once the terminals finish starting." -ForegroundColor Cyan
