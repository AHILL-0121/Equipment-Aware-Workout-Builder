<#
.SYNOPSIS
    Starts the integrated CoachPlan stack (AI/ML service, FastAPI backend, Next.js frontend).
.DESCRIPTION
    Launches only the CoachPlan services, waits for readiness/health checks, records PIDs
    in .coachplan-pids.json (used by stop-coachplan.ps1), and opens the browser.
    Does NOT reset, reseed, or migrate the database automatically.
#>
param(
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$AimlDir = Join-Path $Root "aiml_service"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$PidFile = Join-Path $Root ".coachplan-pids.json"
$LogDir = Join-Path $Root ".coachplan-logs"

function Test-PortOpen {
    param([int]$Port)
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $connected = $async.AsyncWaitHandle.WaitOne(300, $false)
        if ($connected) { $client.EndConnect($async) }
        $client.Close()
        return $connected
    } catch {
        return $false
    }
}

function Wait-ForHttp {
    param([string]$Url, [string]$Name, [int]$TimeoutSeconds = 45)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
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

Write-Host "=== CoachPlan Integrated Startup ===" -ForegroundColor Cyan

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

New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$started = @()

try {
    # 4. Start AI/ML service if configured
    if ($StartAiml) {
        Write-Host "Starting PS16 AI/ML Service on http://localhost:8001 ..."
        $aimlProc = Start-Process -FilePath $VenvPython `
            -ArgumentList "-m", "uvicorn", "app:app", "--host", "localhost", "--port", "8001" `
            -WorkingDirectory $AimlDir `
            -RedirectStandardOutput (Join-Path $LogDir "aiml.out.log") `
            -RedirectStandardError (Join-Path $LogDir "aiml.err.log") `
            -PassThru
        $started += @{ name = "aiml_service"; pid = $aimlProc.Id; port = 8001 }
    }

    # 5. Start FastAPI backend
    Write-Host "Starting FastAPI Backend on http://localhost:8000 ..."
    $backendProc = Start-Process -FilePath $VenvPython `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "localhost", "--port", "8000" `
        -WorkingDirectory $BackendDir `
        -RedirectStandardOutput (Join-Path $LogDir "backend.out.log") `
        -RedirectStandardError (Join-Path $LogDir "backend.err.log") `
        -PassThru
    $started += @{ name = "backend"; pid = $backendProc.Id; port = 8000 }

    # 6. Start Next.js frontend
    Write-Host "Starting Next.js Frontend on http://localhost:3000 ..."
    $npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
    if (-not $npmCmd) { $npmCmd = "npm" }
    $frontendProc = Start-Process -FilePath $npmCmd `
        -ArgumentList "run", "dev", "--", "-H", "localhost", "-p", "3000" `
        -WorkingDirectory $FrontendDir `
        -RedirectStandardOutput (Join-Path $LogDir "frontend.out.log") `
        -RedirectStandardError (Join-Path $LogDir "frontend.err.log") `
        -PassThru
    $started += @{ name = "frontend"; pid = $frontendProc.Id; port = 3000 }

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
        exit 1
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
        Start-Process "http://localhost:3000/login"
    }
    exit 0
} catch {
    Write-Host "`nStartup failed: $($_.Exception.Message)" -ForegroundColor Red
    if ($started.Count -gt 0) {
        $started | ConvertTo-Json -Depth 3 | Set-Content -Path $PidFile -Encoding UTF8
        & (Join-Path $Root "stop-coachplan.ps1")
    }
    exit 1
}
