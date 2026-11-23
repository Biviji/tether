#!/usr/bin/env bash
# One-time setup: creates .venv at the repo root and installs the desktop agent's dependencies.
#   ./scripts/setup.sh
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
venv="$repo/.venv"
python="$venv/bin/python"
[[ -x "$python" || ! -x "$venv/Scripts/python.exe" ]] || python="$venv/Scripts/python.exe"   # Git Bash on Windows

if [[ ! -x "$python" ]]; then
    base="$(command -v python3 || command -v python || true)"
    if [[ -z "$base" ]]; then
        echo "Python 3.10+ is required but was not found on PATH." >&2
        exit 1
    fi
    echo "Creating virtual environment in $venv"
    "$base" -m venv "$venv"
fi

echo "Installing desktop agent dependencies"
"$python" -m pip install --upgrade pip --quiet
"$python" -m pip install -r "$repo/apps/desktop-agent/requirements.txt"

printf '\nDone. Start the agent with:  ./scripts/dev.sh\n'
