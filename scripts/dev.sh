#!/usr/bin/env bash
# Updates Tether from GitHub, then runs the desktop agent. macOS and Linux twin of dev.ps1.
#
#   ./scripts/dev.sh                          # expose this repository
#   ./scripts/dev.sh ~/code/myproj --port 9000
#   ./scripts/dev.sh --no-update              # skip the GitHub check (see update.sh)
#   ./scripts/dev.sh --new-token              # invalidate old phone links
#   ./scripts/dev.sh ~/practice --practice    # one file at a time, no tests or commands
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python="$repo/.venv/bin/python"
[[ -x "$python" || ! -x "$repo/.venv/Scripts/python.exe" ]] || python="$repo/.venv/Scripts/python.exe"   # Git Bash on Windows

project="$repo"
port=8765
new_token=0
practice=0
no_update=0
original_args=("$@")
while [[ $# -gt 0 ]]; do
    case "$1" in
        --port)       port="$2"; shift 2 ;;
        --port=*)     port="${1#*=}"; shift ;;
        --new-token)  new_token=1; shift ;;
        --practice)   practice=1; shift ;;
        --no-update)  no_update=1; shift ;;
        --web-ui)     shift 2 ;;            # ignored: there is only one phone app now
        --web-ui=*)   shift ;;
        -h|--help)    sed -n '2,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
        -*)           echo "Unknown option: $1" >&2; exit 2 ;;
        *)            project="$1"; shift ;;
    esac
done

if [[ $no_update -eq 0 ]]; then
    before="$(cksum < "${BASH_SOURCE[0]}")"
    "$repo/scripts/update.sh" || true
    if [[ "$(cksum < "${BASH_SOURCE[0]}")" != "$before" ]]; then
        # The update changed this script: run the new version instead of the one already loaded.
        exec "${BASH_SOURCE[0]}" "${original_args[@]}" --no-update
    fi
fi

if [[ ! -x "$python" ]]; then
    echo "No virtual environment yet, running setup first."
    "$repo/scripts/setup.sh"
fi

if [[ ! -f "$repo/apps/web/out/index.html" ]]; then
    if ! command -v npm >/dev/null 2>&1; then
        echo "The phone app (apps/web) isn't built and Node.js isn't installed. Install Node 24+ from nodejs.org, then run this again." >&2
        exit 1
    fi
    echo "The phone app isn't built yet, building it once..."
    (cd "$repo/apps/web" && npm ci --no-audit --no-fund && npm run build)
fi

agent_args=("$repo/apps/desktop-agent/src/main.py" "$project" --port "$port")
[[ $new_token -eq 1 ]] && agent_args+=(--new-token)
[[ $practice -eq 1 ]] && agent_args+=(--practice)
exec "$python" "${agent_args[@]}"
