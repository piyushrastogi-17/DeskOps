<#
.SYNOPSIS
  Runs the complete DeskOps verification suite:
  Backend TypeScript + Build + Vitest with V8 Coverage, Frontend Lint + Build, and Playwright E2E.
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Invoke-Checked {
  param([scriptblock]$Command, [string]$Label)
  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Label failed with exit code $LASTEXITCODE"
  }
}

Write-Host "`n=== 1/4 Backend TypeScript Check & Build ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "Backend")
try {
  Invoke-Checked { npm.cmd run typecheck } "Backend typecheck"
  Invoke-Checked { npm.cmd run build } "Backend build"

  Write-Host "`n=== 2/4 Backend Vitest Suite with Coverage ===" -ForegroundColor Cyan
  $env:NODE_ENV = "test"
  Invoke-Checked { npx.cmd vitest run src --coverage } "Backend Vitest suite"
} finally {
  Pop-Location
}

Write-Host "`n=== 3/4 Frontend Lint & Production Build ===" -ForegroundColor Cyan
Push-Location (Join-Path $Root "Frontend")
try {
  Invoke-Checked { npm.cmd run lint } "Frontend lint"
  Invoke-Checked { npm.cmd run build } "Frontend build"

  Write-Host "`n=== 4/4 Playwright End-to-End Tests ===" -ForegroundColor Cyan
  Invoke-Checked { npx.cmd playwright test } "Playwright E2E tests"
} finally {
  Pop-Location
}

Write-Host "`nAll DeskOps checks and test suites PASSED!" -ForegroundColor Green
