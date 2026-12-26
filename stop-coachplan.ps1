<#
.SYNOPSIS
    Stops only verified CoachPlan process trees recorded by start-coachplan.ps1.
#>
$ErrorActionPreference = "Stop"
$PidFile = Join-Path $PSScriptRoot ".coachplan-pids.json"
if (-not (Test-Path -LiteralPath $PidFile)) {
    Write-Host "No CoachPlan services tracked."
    return
}

$entries = Get-Content -LiteralPath $PidFile -Raw | ConvertFrom-Json
$remaining = @()
foreach ($entry in $entries) {
    $proc = Get-Process -Id ([int]$entry.pid) -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    # Old records without a creation timestamp cannot prove ownership.
    if (-not $entry.started -or -not $entry.executable -or
        $proc.StartTime.ToUniversalTime().Ticks.ToString() -ne $entry.started -or
        $proc.Path -ne $entry.executable -or
        $entry.name -notin @("aiml_service","backend","frontend")) {
        Write-Warning "Unverified PID $($entry.pid). Left the process running."
        $remaining += $entry
        continue
    }
    Write-Host "Stopping $($entry.name) (PID $($entry.pid))..."
    & taskkill.exe /PID $proc.Id /T /F | Out-Null
    if ($LASTEXITCODE -ne 0 -and -not $proc.HasExited) { $remaining += $entry }
}
if ($remaining.Count) {
    $remaining | ConvertTo-Json | Set-Content -LiteralPath $PidFile -Encoding UTF8
    throw "Some processes could not be verified or stopped. Check .coachplan-pids.json."
}
Remove-Item -LiteralPath $PidFile -Force
Write-Host "CoachPlan shutdown complete." -ForegroundColor Cyan
