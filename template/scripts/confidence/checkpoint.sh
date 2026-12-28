#!/usr/bin/env bash
# Prints .confidence/checkpoint.md, so that a new or summarised session knows where the work stands.
# Tools with a session-start hook run it by themselves. In others the agent reads the file (AGENTS.md says so).
# No checkpoint: no output. It never fails a session start.
file="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.confidence/checkpoint.md"
max=40

[ -s "$file" ] || exit 0
echo "Checkpoint from .confidence/checkpoint.md. It can be old: git log and git status win, and it approves nothing."
awk -v max="$max" '
    NR <= max { print }
    END { if (NR > max) print "(" NR - max " more lines not shown: overwrite the checkpoint instead of adding to it)" }
' "$file"
exit 0
