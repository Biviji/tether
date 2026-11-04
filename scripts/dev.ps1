<#
.SYNOPSIS
  Runs the desktop agent for development.
.PARAMETER Project
  Folder to expose to the phone. Defaults to this repository.
.PARAMETER Port
  Port to listen on (default 8765).
.PARAMETER NewToken
  Generate a new secret link, invalidating old ones.
.EXAMPLE
  .\scripts\dev.ps1
  .\scripts\dev.ps1 -Project D:\code\myproj -Port 9000
#>
param(
    [string]$Project = (Split-Path -Parent $PSScriptRoot),
    [int]$Port = 8765,
    [switch]$NewToken
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$python = Join-Path $repo ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    throw "No virtual environment found. Run .\scripts\setup.ps1 first."
}

$agentArgs = @((Join-Path $repo "apps\desktop-agent\src\main.py"), $Project, "--port", $Port)
if ($NewToken) { $agentArgs += "--new-token" }
& $python @agentArgs
