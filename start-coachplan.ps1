<#
.SYNOPSIS
    Starts the integrated CoachPlan stack (AI/ML service, FastAPI backend, Next.js frontend).
.DESCRIPTION
    Launches only the CoachPlan services, waits for readiness/health checks, records PIDs
    in .coachplan-pids.json (used by stop-coachplan.ps1), and opens the browser.
    Does NOT reset, reseed, or migrate the database automatically.
#>
param(
    [switch]$NoBrowser,
    [ValidateSet("Development", "Production")]
    [string]$Mode = "Development"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$AimlDir = Join-Path $Root "aiml_service"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$PidFile = Join-Path $Root ".coachplan-pids.json"
$LogDir = Join-Path $Root ".coachplan-logs"

# Hash inputs, including relative paths so removals and renames invalidate a build.
# Record only fingerprints, never environment values.
function Get-Fingerprint($Files, [string]$Context) {
    $parts = foreach ($file in ($Files | Sort-Object FullName)) {
        $relative = $file.FullName.Substring($FrontendDir.Length)
        $relative + "=" + (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    }
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($Context + "|" + ($parts -join "|"))
        return [Convert]::ToBase64String($sha.ComputeHash($bytes))
    } finally { $sha.Dispose() }
}

function Get-FrontendInputs {
    $files = @(
        Get-ChildItem -LiteralPath "$FrontendDir\src", "$FrontendDir\public" -File -Recurse -Force
        Get-ChildItem -LiteralPath $FrontendDir -File -Force | Where-Object {
            $_.Name -match '^(\.env($|\.)|package(-lock)?\.json$|tsconfig\.json$|.*\.config\.|middleware\.|proxy\.)'
        }
        Get-Item -LiteralPath "$FrontendDir\node_modules\next\package.json"
    )
    $settings = @(
        & node.exe -v
        Get-ChildItem Env: | Where-Object { $_.Name -match '^(NEXT_PUBLIC_|API_INTERNAL_URL$|NODE_ENV$)' } |
            Sort-Object Name | ForEach-Object { $_.Name + "=" + $_.Value }
    )
    return Get-Fingerprint $files ($settings -join "|")
}

function Get-BuildOutputs {
    $dist = Join-Path $FrontendDir ".next"
    foreach ($required in "BUILD_ID","server","static","routes-manifest.json","required-server-files.json") {
        if (-not (Test-Path -LiteralPath (Join-Path $dist $required))) { return "" }
    }
    $files = @(
        Get-ChildItem -LiteralPath $dist -File | Where-Object { $_.Extension -eq ".json" -or $_.Name -eq "BUILD_ID" }
        # Next creates runtime route entries on the first visit to each page.
        Get-ChildItem -LiteralPath "$dist\server","$dist\static" -File -Recurse |
            Where-Object { $_.FullName -notmatch '\\server\\route-cache\\' }
    )
    return Get-Fingerprint $files "production"
}

function Confirm-ProductionBuild {
    $stamp = Join-Path $LogDir "production-build.json"
    $inputs = Get-FrontendInputs
    if (Test-Path -LiteralPath $stamp) {
        try {
            $saved = Get-Content -LiteralPath $stamp -Raw | ConvertFrom-Json
            if ($saved.inputs -eq $inputs -and $saved.outputs -and $saved.outputs -eq (Get-BuildOutputs)) {
                Write-Host "[OK] Reusing verified Next.js production build."
                return
            }
        } catch { Write-Warning "Build verification failed. Rebuilding." }
    }
    Push-Location $FrontendDir
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Next.js production build failed." }
    } finally { Pop-Location }
    $outputs = Get-BuildOutputs
    if (-not $outputs -or $inputs -ne (Get-FrontendInputs)) {
        throw "Incomplete build or frontend inputs changed during compilation. Run startup again."
    }
    @{ inputs = $inputs; outputs = $outputs } | ConvertTo-Json | Set-Content -LiteralPath $stamp -Encoding UTF8
}

function New-ServiceRecord($Process, $Name, $Port) {
    # Path can still be null immediately after Start-Process returns.
    # npm.cmd runs under the Windows command interpreter.
    $executable = if ($Name -eq "frontend") { $env:ComSpec } else { $VenvPython }
    return @{
        name = $Name
        pid = $Process.Id
        port = $Port
        mode = $Mode
        executable = $executable
        started = $Process.StartTime.ToUniversalTime().Ticks.ToString()
    }
}

function Test-PortOpen {
    param([int]$Port)
    # Reserve-check both address families. A listener on either blocks startup.
    foreach ($address in "127.0.0.1", "::1") {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Parse($address), $Port)
        try {
            $listener.ExclusiveAddressUse = $true
            $listener.Start()
        } catch { return $true } finally { $listener.Stop() }
    }
    return $false
}

function Wait-ForHttp {
    param([string]$Url, [string]$Name, [int]$TimeoutSeconds = 45)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 12
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                Write-Host "[OK] $Name ready at $Url" -ForegroundColor Green
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    Write-Host "[FAIL] $Name did not become ready at $Url within ${TimeoutSeconds}s" -ForegroundColor Red
    return $false
}

Write-Host "=== CoachPlan Integrated Startup ($Mode) ===" -ForegroundColor Cyan

# 1. Verify prerequisites
if (-not (Test-Path $VenvPython)) {
    throw "Backend virtual environment not found at $VenvPython. Create it and run: pip install -r backend\requirements.txt"
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm is not installed or not in PATH."
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    throw "Frontend dependencies missing. Run: cd frontend; npm ci"
}

# 2. Verify environment files
$BackendEnv = Join-Path $BackendDir ".env"
$FrontendEnv = Join-Path $FrontendDir ".env.local"
if (-not (Test-Path $BackendEnv)) {
    throw "Missing backend\.env. Copy backend\.env.example to backend\.env and configure DATABASE_URL and JWT_SECRET_KEY."
}
if (-not (Test-Path $FrontendEnv)) {
    throw "Missing frontend\.env.local. Copy frontend\.env.example to frontend\.env.local."
}

$envLines = Get-Content $BackendEnv | Where-Object { $_ -notmatch '^\s*#' -and $_ -match '=' }
$envMap = @{}
foreach ($line in $envLines) {
    $idx = $line.IndexOf('=')
    if ($idx -gt 0) {
        $envMap[$line.Substring(0, $idx).Trim()] = $line.Substring($idx + 1).Trim()
    }
}
if ([string]::IsNullOrWhiteSpace($envMap["DATABASE_URL"])) {
    throw "DATABASE_URL is empty in backend\.env. Configure your development PostgreSQL URL first."
}
if ([string]::IsNullOrWhiteSpace($envMap["JWT_SECRET_KEY"]) -or $envMap["JWT_SECRET_KEY"].Length -lt 32) {
    throw "JWT_SECRET_KEY in backend\.env must be at least 32 characters."
}

$StartAiml = ($envMap["ML_MODE"] -eq "api" -and $envMap["ML_ADAPTER"] -eq "aiml_service")

New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$lock = [IO.File]::Open((Join-Path $LogDir "startup.lock"), "OpenOrCreate", "ReadWrite", "None")
$started = @()
$oldBytecode = $env:PYTHONDONTWRITEBYTECODE
try {
    $env:PYTHONDONTWRITEBYTECODE = "1"
    if (Test-Path -LiteralPath $PidFile) {
        foreach ($entry in (Get-Content -LiteralPath $PidFile -Raw | ConvertFrom-Json)) {
            if (Get-Process -Id $entry.pid -ErrorAction SilentlyContinue) {
                throw "CoachPlan process IDs are already tracked. Run .\stop-coachplan.ps1 before changing modes."
            }
        }
    }
    # 3. Check ports before launching
    $portsToCheck = @(
        @{ Port = 8000; Name = "FastAPI Backend" },
        @{ Port = 3000; Name = "Next.js Frontend" }
    )
    if ($StartAiml) {
        $portsToCheck += @{ Port = 8001; Name = "PS16 AI/ML Service" }
    }
    foreach ($item in $portsToCheck) {
        if (Test-PortOpen -Port $item.Port) {
            throw "Port $($item.Port) ($($item.Name)) is already in use. Run .\stop-coachplan.ps1 or free the port first."
        }
    }

    $scriptName = "dev"
    if ($Mode -eq "Production") {
        Confirm-ProductionBuild
        $scriptName = "start"
    }
    # 4. Start AI/ML service if configured
    if ($StartAiml) {
        Write-Host "Starting PS16 AI/ML Service on http://localhost:8001 ..."
        $aimlProc = Start-Process -WindowStyle Hidden -FilePath $VenvPython `
            -ArgumentList "-m", "uvicorn", "app:app", "--host", "localhost", "--port", "8001" `
            -WorkingDirectory $AimlDir `
            -RedirectStandardOutput (Join-Path $LogDir "aiml.out.log") `
            -RedirectStandardError (Join-Path $LogDir "aiml.err.log") `
            -PassThru
        $started += New-ServiceRecord $aimlProc "aiml_service" 8001
    }

    # 5. Start FastAPI backend
    Write-Host "Starting FastAPI Backend on http://localhost:8000 ..."
    $backendProc = Start-Process -WindowStyle Hidden -FilePath $VenvPython `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "localhost", "--port", "8000" `
        -WorkingDirectory $BackendDir `
        -RedirectStandardOutput (Join-Path $LogDir "backend.out.log") `
        -RedirectStandardError (Join-Path $LogDir "backend.err.log") `
        -PassThru
    $started += New-ServiceRecord $backendProc "backend" 8000

    # 6. Start Next.js frontend
    Write-Host "Starting Next.js Frontend on http://localhost:3000 ..."
    $npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
    if (-not $npmCmd) { $npmCmd = "npm" }
    $frontendProc = Start-Process -WindowStyle Hidden -FilePath $npmCmd `
        -ArgumentList "run", $scriptName, "--", "-H", "localhost", "-p", "3000" `
        -WorkingDirectory $FrontendDir `
        -RedirectStandardOutput (Join-Path $LogDir "frontend.out.log") `
        -RedirectStandardError (Join-Path $LogDir "frontend.err.log") `
        -PassThru
    $started += New-ServiceRecord $frontendProc "frontend" 3000

    $started | ConvertTo-Json -Depth 3 | Set-Content -Path $PidFile -Encoding UTF8

    # 7. Wait for readiness
    $allOk = $true
    if ($StartAiml) {
        if (-not (Wait-ForHttp -Url "http://localhost:8001/health" -Name "PS16 AI/ML Service")) { $allOk = $false }
    }
    if (-not (Wait-ForHttp -Url "http://localhost:8000/api/health" -Name "FastAPI Backend")) { $allOk = $false }
    if (-not (Wait-ForHttp -Url "http://localhost:3000/login" -Name "Next.js Frontend" -TimeoutSeconds 60)) { $allOk = $false }

    if (-not $allOk) {
        Write-Host "`nOne or more services failed health checks. Inspect logs in: $LogDir" -ForegroundColor Yellow
        throw "Services failed readiness checks."
    }
    foreach ($entry in $started) {
        if (-not (Get-Process -Id $entry.pid -ErrorAction SilentlyContinue)) { throw "$($entry.name) stopped during startup." }
    }

    Write-Host "`n=== CoachPlan is Running ===" -ForegroundColor Green
    Write-Host "  Frontend : http://localhost:3000/login"
    Write-Host "  Backend  : http://localhost:8000/docs"
    Write-Host "  Health   : http://localhost:8000/api/health"
    if ($StartAiml) {
        Write-Host "  AI/ML    : http://localhost:8001/docs"
    }
    Write-Host "  Logs     : $LogDir"
    Write-Host "  Stop all : .\stop-coachplan.ps1"

    if (-not $NoBrowser) {
        Start-Process "http://localhost:3000/login" -WindowStyle Hidden
    }
} catch {
    Write-Host "`nStartup failed: $($_.Exception.Message)" -ForegroundColor Red
    if ($started.Count -gt 0) {
        $started | ConvertTo-Json -Depth 3 | Set-Content -Path $PidFile -Encoding UTF8
        & (Join-Path $Root "stop-coachplan.ps1")
    }
    throw
} finally {
    $env:PYTHONDONTWRITEBYTECODE = $oldBytecode
    $lock.Dispose()
}
