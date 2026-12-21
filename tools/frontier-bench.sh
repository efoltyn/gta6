#!/bin/bash
# Compare fresh browser launches. Run from the project root with an output folder.
set -eu
dir="${1:?Give the results directory}"
mkdir -p "$dir"
dir="$(cd "$dir" && pwd)"
for layer in ${LAYERS:-0 1 2 3 4 5 6 7 eight travel}; do
  query="frontier=1&layer=$layer"
  export FRONTIER_PROBE=tools/frontier-probe.js
  unset FRONTIER_RELOAD
  case "$layer" in
    eight) query="frontier=1&layer=6&towns=8";;
    travel) query="frontier=1&layer=7"; export FRONTIER_PROBE=tools/frontier-contract.js FRONTIER_RELOAD=1;;
  esac
  node tools/speed.mjs --device phone --modes city --load --query "$query" --json "$dir/$layer.json" >"$dir/$layer.log" 2>&1
done
