<#
.SYNOPSIS
  Updates Tether from GitHub, then runs the desktop agent.
.PARAMETER Project
  Folder to expose to the phone. Defaults to this repository.
.PARAMETER Port
  Port to listen on (default 8765).
.PARAMETER NewToken
  Generate a new secret link, invalidating old ones.
.PARAMETER Practice
  Practice mode: Run file runs the open file on its own; no tests or typed commands.
.PARAMETER NoUpdate
  Start the current version without checking GitHub (see update.ps1).
.EXAMPLE
  .\scripts\dev.ps1
  .\scripts\dev.ps1 -Project D:\code\myproj -Port 9000
  .\scripts\dev.ps1 -NoUpdate
#>
param(
    [string]$Project = (Split-Path -Parent $PSScriptRoot),
    [int]$Port = 8765,
    [switch]$NewToken,
    [switch]$Practice,
    [switch]$NoUpdate,
    # Ignored. There is only one phone app now; kept so older command lines still run.
    [Parameter(DontShow)][string]$WebUi
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$python = Join-Path $repo ".venv\Scripts\python.exe"

if (-not $NoUpdate) {
    $before = (Get-FileHash $PSCommandPath).Hash
    & (Join-Path $PSScriptRoot "update.ps1")
    if ((Get-FileHash $PSCommandPath).Hash -ne $before) {
        # The update changed this script: run the new version instead of the one already loaded.
        & $PSCommandPath @PSBoundParameters -NoUpdate
        exit $LASTEXITCODE
    }
}

if (-not (Test-Path $python)) {
    Write-Host "No virtual environment yet, running setup first."
    & (Join-Path $PSScriptRoot "setup.ps1")
}

$web = Join-Path $repo "apps\web"
if (-not (Test-Path (Join-Path $web "out\index.html"))) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Write-Error "The phone app (apps/web) isn't built and Node.js isn't installed. Install Node 24+ from nodejs.org, then run this again."
    }
    Write-Host "The phone app isn't built yet, building it once..."
    Push-Location $web
    try { npm ci --no-audit --no-fund; if ($LASTEXITCODE -eq 0) { npm run build } } finally { Pop-Location }
}

$agentArgs = @((Join-Path $repo "apps\desktop-agent\src\main.py"), $Project, "--port", $Port)
if ($NewToken) { $agentArgs += "--new-token" }
if ($Practice) { $agentArgs += "--practice" }
& $python @agentArgs
