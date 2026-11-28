#!/usr/bin/env bash
#
# Rebuild the roster builder's boxer data from the live Fight Night League and
# publish it to GitHub Pages -- but only when something actually changed.
#
# Driven by the systemd user timer in scripts/systemd/fnf-roster-builder.timer.
# Safe to run by hand at any time:   scripts/publish.sh
#
# Reads ~/.local/share/fnf-tournament READ-ONLY (via build_data.py). Unattended
# by design: no ssh-agent, no keyring, no interactive git, and nothing is
# pushed unless the unit tests pass on the rebuilt data.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

LOG="$ROOT/var/publish.log"
mkdir -p "$ROOT/var"
if [ -f "$LOG" ] && [ "$(wc -l < "$LOG")" -gt 4000 ]; then
	tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi
if [ -z "${PUBLISH_TO_TTY:-}" ]; then exec >> "$LOG" 2>&1; fi
echo "=== $(date -Is) ==="

# One run at a time, even if a manual run overlaps the timer.
exec 9> "$ROOT/var/publish.lock"
if ! flock -n 9; then echo "skip: another publish is running"; exit 0; fi

export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/id_ed25519 -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
# git identity is unset globally on this machine; state it per invocation.
GIT=(git -c user.name="Buddyboy2007" -c user.email="Buddyboy2007@users.noreply.github.com")

FNF_ROOT="${FNF_ROOT:-$HOME/.local/share/fnf-tournament}"
if [ ! -f "$FNF_ROOT/site/league.json" ]; then
	echo "skip: league data not found at $FNF_ROOT/site/league.json (site keeps its last published data)"
	exit 0
fi

python3 scripts/build_data.py

# The league stamps every rebuild; if nothing but the stamp moved, keep the old file.
if "${GIT[@]}" cat-file -e HEAD:data/boxers.json 2>/dev/null; then
	same=$(python3 - <<'EOF'
import json, subprocess
new = json.load(open("data/boxers.json"))
old = json.loads(subprocess.check_output(["git", "show", "HEAD:data/boxers.json"]))
new.pop("generated_at", None); old.pop("generated_at", None)
print("1" if new == old else "0")
EOF
)
	if [ "$same" = "1" ]; then "${GIT[@]}" checkout -q -- data/boxers.json; fi
fi

if [ -z "$("${GIT[@]}" status --porcelain)" ]; then
	echo "no change"
	exit 0
fi

# Never publish data the app cannot use: restore the last good build if tests fail.
if ! node --test tests/unit/ > "$ROOT/var/last-test.log" 2>&1; then
	echo "unit tests FAILED on the rebuilt data; not publishing (see var/last-test.log)"
	"${GIT[@]}" checkout -q -- data assets 2>/dev/null || true
	"${GIT[@]}" clean -fdq -- data assets 2>/dev/null || true
	exit 1
fi

"${GIT[@]}" add -A
"${GIT[@]}" commit -q -m "Roster data update $(date '+%Y-%m-%d %H:%M')"
"${GIT[@]}" push -q origin HEAD:main
echo "published $("${GIT[@]}" rev-parse --short HEAD)"
