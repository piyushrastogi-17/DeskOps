<#
.SYNOPSIS
  Verifies local DeskOps Backend (/health, /ready, /docs) and Frontend (http://localhost:5173) health.
#>
$ErrorActionPreference = "Continue"

$BackendUrl = if ($env:BACKEND_URL) { $env:BACKEND_URL.TrimEnd("/") } else { "http://localhost:5000" }
$FrontendUrl = if ($env:FRONTEND_URL) { $env:FRONTEND_URL.TrimEnd("/") } else { "http://localhost:5173" }

Write-Host "`n=== DeskOps Local Health Check ===" -ForegroundColor Cyan
$failed = $false

function Test-Endpoint {
  param([string]$Label, [string]$Url, [hashtable]$Headers = @{})
  try {
    $res = Invoke-WebRequest -Uri $Url -Headers $Headers -UseBasicParsing -TimeoutSec 5
    Write-Host "[PASS] $Label ($Url) -> HTTP $($res.StatusCode)" -ForegroundColor Green
    if ($Label -eq "Backend /ready") {
      Write-Host "       $($res.Content)" -ForegroundColor DarkGray
    }
    if ($Headers.ContainsKey("Origin")) {
      $acao = $res.Headers["Access-Control-Allow-Origin"]
      if ($acao -eq $Headers["Origin"]) {
        Write-Host "       CORS ACAO verified: $acao" -ForegroundColor Green
      } else {
        Write-Warning "CORS mismatch! Expected ACAO=$($Headers['Origin']), got '$acao'"
        $script:failed = $true
      }
    }
  } catch {
    Write-Host "[FAIL] $Label ($Url) -> $($_.Exception.Message)" -ForegroundColor Red
    $script:failed = $true
  }
}

Test-Endpoint -Label "Backend /health" -Url "$BackendUrl/health" -Headers @{ Origin = $FrontendUrl }
Test-Endpoint -Label "Backend /ready" -Url "$BackendUrl/ready"
Test-Endpoint -Label "OpenAPI /docs/openapi.json" -Url "$BackendUrl/docs/openapi.json"
Test-Endpoint -Label "Frontend SPA" -Url "$FrontendUrl/"

if ($failed) {
  Write-Host "`nOne or more health checks failed." -ForegroundColor Red
  exit 1
}

Write-Host "`nAll DeskOps local services are healthy!" -ForegroundColor Green
exit 0
