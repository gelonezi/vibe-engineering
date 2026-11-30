#!/usr/bin/env bash
# Runs the app's tests with Node's own test runner: its modules one by one,
# then the server against the stand-in gh and the fixtures of tests/next.
# Needs Node 22 or later, git and jq (1.7 or newer on Windows); no GitHub.
# Run: bash tests/app/run.sh
set -euo pipefail
command -v node > /dev/null 2>&1 || { echo "FAIL: this test needs Node.js, and node is not installed"; exit 1; }
major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$major" -ge 22 ] || { echo "FAIL: the app needs Node.js 22 or later, and this is $(node --version)"; exit 1; }
command -v jq > /dev/null 2>&1 || { echo "FAIL: this test needs jq, and jq is not installed"; exit 1; }
# A jq built for Windows ends each line with a carriage return; tests/next/run.sh says why -b stops it.
export GH_STUB_JQ=""
if [ "$(jq -n 1 | wc -c | tr -d ' ')" = 3 ]; then
  [ "$(jq -b -n 1 2> /dev/null | wc -c | tr -d ' ')" = 2 ] || { echo "FAIL: this jq ends each line with a carriage return and has no binary mode (-b): here the test needs jq 1.7 or newer"; exit 1; }
  GH_STUB_JQ=-b
fi
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT
if node --test --test-reporter=spec "$here/lib.test.mjs" "$here/guide.test.mjs" "$here/health.test.mjs" "$here/server.test.mjs" > "$out" 2>&1; then
  pass="$(grep -c '✔' "$out" || true)"
  echo "PASS: $pass app checks"
else
  cat "$out"
  echo "FAIL: the app's tests failed"
  exit 1
fi
