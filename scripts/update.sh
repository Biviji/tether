#!/usr/bin/env bash
# Brings this copy of Tether up to date with GitHub: fast-forwards main,
# reinstalls the agent's dependencies if requirements.txt changed, and rebuilds
# the phone app if apps/web changed and it was built before.
#
# Safe to run any time; dev.sh runs it on every start. It never overwrites work:
# it only updates when the repo is on `main` with no uncommitted changes, and only
# by fast-forward. Any problem (offline, local commits, another branch...) is
# reported as a warning and the current version is kept.
#
# Exit code: 0 = up to date or updated, 1 = skipped (a warning was printed).
#   ./scripts/update.sh
set -uo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
requirements="$repo/apps/desktop-agent/requirements.txt"
python="$repo/.venv/bin/python"
[[ -x "$python" || ! -x "$repo/.venv/Scripts/python.exe" ]] || python="$repo/.venv/Scripts/python.exe"   # Git Bash on Windows

skip() {
    echo "WARNING: Update skipped: $1. Starting the current version." >&2
    exit 1
}

git_() {
    # Never prompt for credentials, and give up on a stalled connection after ~10 s.
    git -C "$repo" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=10 "$@"
}

command -v git >/dev/null 2>&1 || skip "git is not installed"
[[ -d "$repo/.git" ]] || skip "this folder is not a git clone"
export GIT_TERMINAL_PROMPT=0

branch="$(git_ rev-parse --abbrev-ref HEAD)"
[[ "$branch" == "main" ]] || skip "on branch '$branch', not main"
[[ -z "$(git_ status --porcelain --untracked-files=no)" ]] || skip "there are uncommitted changes"

echo "Checking GitHub for updates..."
git_ fetch --quiet origin main || skip "can't reach GitHub"

local_rev="$(git_ rev-parse HEAD)"
remote_rev="$(git_ rev-parse origin/main)"
if [[ "$local_rev" == "$remote_rev" ]]; then
    echo "Tether is up to date."
    exit 0
fi
git_ merge-base --is-ancestor HEAD origin/main || skip "this copy has commits that aren't on GitHub"

old_requirements="$(git_ rev-parse HEAD:apps/desktop-agent/requirements.txt)"
git_ merge --ff-only --quiet origin/main || skip "git couldn't fast-forward"

echo "Updated to the latest version:"
git_ log --oneline "$local_rev..HEAD"

new_requirements="$(git_ rev-parse HEAD:apps/desktop-agent/requirements.txt)"
if [[ "$old_requirements" != "$new_requirements" && -x "$python" ]]; then
    echo "Dependencies changed, installing..."
    "$python" -m pip install --quiet -r "$requirements" \
        || echo "WARNING: pip install failed; run ./scripts/setup.sh by hand." >&2
fi

if ! git_ diff --quiet "$local_rev" HEAD -- apps/web && [[ -d "$repo/apps/web/out" ]] && command -v npm >/dev/null 2>&1; then
    echo "The phone app changed, rebuilding..."
    (cd "$repo/apps/web" && npm ci --no-audit --no-fund --silent && npm run build --silent) \
        || echo "WARNING: rebuilding apps/web failed; run ./scripts/setup.sh by hand." >&2
fi
exit 0
