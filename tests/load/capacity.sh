#!/usr/bin/env bash
# Runs the capacity measurement against the stack in this folder and records CPU use.
# Usage: TOKEN=<share token> tests/load/capacity.sh guests|steps [label]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
scenario=${1:-guests}
label=${2:-$scenario}
out=${CAPACITY_OUT:-$here/out}
mkdir -p "$out"
# shellcheck disable=SC2046 # one argument per container id
( while true; do docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' $(docker compose -f "$here/compose.yaml" ps -q) | sed "s/^/$(date +%T) /"; sleep 5; done ) > "$out/$label-stats.log" 2>&1 &
stats=$!
trap 'kill $stats 2>/dev/null' EXIT
SCENARIO=$scenario k6 run --quiet --summary-export "$out/$label.json" "$here/event-capacity.js" 2>&1 | tee "$out/$label.log"
