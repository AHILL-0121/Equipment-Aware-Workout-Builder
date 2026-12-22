<#
.SYNOPSIS
    Stops only the CoachPlan processes launched by start-coachplan.ps1.
#>
$ErrorActionPreference = "SilentlyContinue"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PidFile = Join-Path $Root ".coachplan-pids.json"

if (-not (Test-Path $PidFile)) {
    Write-Host "No .coachplan-pids.json found. Nothing started by start-coachplan.ps1 to stop." -ForegroundColor Yellow
    exit 0
}

$entries = Get-Content $PidFile -Raw | ConvertFrom-Json
if ($entries -isnot [System.Array]) {
    $entries = @($entries)
}

foreach ($entry in $entries) {
    $pidVal = [int]$entry.pid
    $name = $entry.name
    $proc = Get-Process -Id $pidVal -ErrorAction SilentlyContinue
    if ($proc) {
        Write-Host "Stopping $name (PID $pidVal)..."
        # Use taskkill /T so child processes (e.g., Next.js worker spawned by npm.cmd) stop cleanly.
        & taskkill.exe /PID $pidVal /T /F | Out-Null
        Write-Host "[OK] Stopped $name (PID $pidVal)" -ForegroundColor Green
    } else {
        Write-Host "[SKIP] $name (PID $pidVal) is not running."
    }
}

Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
Write-Host "CoachPlan shutdown complete." -ForegroundColor Cyan
