<#
.SYNOPSIS
  One-time setup: creates .venv at the repo root, installs the desktop agent's dependencies
  and, when Node.js is installed, builds the phone app (apps/web).
.EXAMPLE
  .\scripts\setup.ps1
#>
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$venv = Join-Path $repo ".venv"
$python = Join-Path $venv "Scripts\python.exe"

if (-not (Test-Path $python)) {
    Write-Host "Creating virtual environment in $venv"
    python -m venv $venv
}

Write-Host "Installing desktop agent dependencies"
& $python -m pip install --upgrade pip --quiet
& $python -m pip install -r (Join-Path $repo "apps\desktop-agent\requirements.txt")

$web = Join-Path $repo "apps\web"
if (Get-Command npm -ErrorAction SilentlyContinue) {
    Write-Host "Building the phone app (apps/web)"
    Push-Location $web
    try {
        npm ci --no-audit --no-fund
        if ($LASTEXITCODE -eq 0) { npm run build }
        if ($LASTEXITCODE -ne 0) { Write-Warning "Building apps/web failed; dev.ps1 tries again before it starts the agent." }
    } finally { Pop-Location }
} else {
    Write-Warning "Node.js not found, so the phone app (apps/web) isn't built. Install Node 24+ from nodejs.org, then run setup again."
}

Write-Host "`nDone. Start the agent with:  .\scripts\dev.ps1"
