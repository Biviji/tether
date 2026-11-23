<#
.SYNOPSIS
  Brings this copy of Tether up to date with GitHub: fast-forwards main,
  reinstalls the agent's dependencies if requirements.txt changed, and rebuilds
  the phone app if apps/web changed and it was built before.
.DESCRIPTION
  Safe to run any time; dev.ps1 runs it on every start. It never overwrites work:
  it only updates when the repo is on `main` with no uncommitted changes, and only
  by fast-forward. Any problem (offline, local commits, another branch...) is
  reported as a warning and the current version is kept.

  Exit code: 0 = up to date or updated, 1 = skipped (a warning was printed).
.EXAMPLE
  .\scripts\update.ps1
#>
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$requirements = Join-Path $repo "apps\desktop-agent\requirements.txt"
$python = Join-Path $repo ".venv\Scripts\python.exe"

function Skip([string]$reason) {
    Write-Warning "Update skipped: $reason. Starting the current version."
    exit 1
}

function Invoke-Git {
    # Never prompt for credentials, and give up on a stalled connection after ~10 s.
    & git.exe -C $repo -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=10 @args
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Skip "git is not installed" }
if (-not (Test-Path (Join-Path $repo ".git"))) { Skip "this folder is not a git clone" }
$env:GIT_TERMINAL_PROMPT = "0"

$branch = Invoke-Git rev-parse --abbrev-ref HEAD
if ($branch -ne "main") { Skip "on branch '$branch', not main" }
if (Invoke-Git status --porcelain --untracked-files=no) { Skip "there are uncommitted changes" }

Write-Host "Checking GitHub for updates..."
Invoke-Git fetch --quiet origin main
if ($LASTEXITCODE -ne 0) { Skip "can't reach GitHub" }

$local = Invoke-Git rev-parse HEAD
$remote = Invoke-Git rev-parse origin/main
if ($local -eq $remote) {
    Write-Host "Tether is up to date."
    exit 0
}
Invoke-Git merge-base --is-ancestor HEAD origin/main
if ($LASTEXITCODE -ne 0) { Skip "this copy has commits that aren't on GitHub" }

$oldRequirements = Invoke-Git rev-parse "HEAD:apps/desktop-agent/requirements.txt"
Invoke-Git merge --ff-only --quiet origin/main
if ($LASTEXITCODE -ne 0) { Skip "git couldn't fast-forward" }

Write-Host "Updated to the latest version:"
Invoke-Git log --oneline "$local..HEAD"

$newRequirements = Invoke-Git rev-parse "HEAD:apps/desktop-agent/requirements.txt"
if ($oldRequirements -ne $newRequirements -and (Test-Path $python)) {
    Write-Host "Dependencies changed, installing..."
    & $python -m pip install --quiet -r $requirements
    if ($LASTEXITCODE -ne 0) { Write-Warning "pip install failed; run .\scripts\setup.ps1 by hand." }
}

$web = Join-Path $repo "apps\web"
Invoke-Git diff --quiet $local HEAD -- apps/web
$webChanged = $LASTEXITCODE -ne 0
if ($webChanged -and (Test-Path (Join-Path $web "out")) -and (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host "The phone app changed, rebuilding..."
    Push-Location $web
    try {
        npm ci --no-audit --no-fund --silent
        if ($LASTEXITCODE -eq 0) { npm run build --silent }
        if ($LASTEXITCODE -ne 0) { Write-Warning "Rebuilding apps/web failed; run .\scripts\setup.ps1 by hand." }
    } finally { Pop-Location }
}
exit 0
