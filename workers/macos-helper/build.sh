#!/bin/sh
# Build the helper and its synthetic checks for this Mac. Output stays in .tmp/.
set -eu
cd "$(dirname "$0")"
out=../../.tmp/macos-helper
mkdir -p "$out"
target="$(uname -m)-apple-macos14.0"
shared="Desktop.swift Controls.swift Capture.swift OverlayPanel.swift"
swiftc -O -target "$target" -warnings-as-errors $shared Helper.swift -o "$out/helper" &
helper=$!
swiftc -target "$target" -warnings-as-errors $shared Check.swift -o "$out/check" &
check=$!
status=0
wait "$helper" || status=1
wait "$check" || status=1
exit "$status"
