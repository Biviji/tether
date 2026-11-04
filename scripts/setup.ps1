<#
.SYNOPSIS
  One-time setup: creates .venv at the repo root and installs the desktop agent's dependencies.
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

Write-Host "`nDone. Start the agent with:  .\scripts\dev.ps1"
