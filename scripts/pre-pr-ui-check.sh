#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DESIGN_FILE="${DESIGN_FILE:-$HOME/.agents/DESIGN.md}"

if [ ! -f "$DESIGN_FILE" ]; then
  echo "pre-pr-ui-check: missing design spec: $DESIGN_FILE" >&2
  exit 1
fi

if [ -f "$ROOT/DESIGN.md" ]; then
  echo "pre-pr-ui-check: duplicate local DESIGN.md found; remove or review override" >&2
  exit 1
fi

if grep -rnIE 'neon-glow|cyberpunk|futuristic-hud|light-leak|luminous-led|text-shadow|drop-shadow' \
  "$ROOT/css" "$ROOT/_includes" "$ROOT/_layouts" "$ROOT/index.html" "$ROOT/404.html"; then
  echo "pre-pr-ui-check: forbidden style or effect from DESIGN.md found" >&2
  exit 1
fi

if ! grep -q '<html[^>]*lang=' "$ROOT/_layouts/default.html"; then
  echo "pre-pr-ui-check: _layouts/default.html must declare <html lang=...>" >&2
  exit 1
fi

if ! grep -q 'focus-visible' "$ROOT/css/main.scss"; then
  echo "pre-pr-ui-check: css/main.scss missing focus-visible accessibility rule" >&2
  exit 1
fi

if ! grep -q 'prefers-reduced-motion' "$ROOT/css/main.scss"; then
  echo "pre-pr-ui-check: css/main.scss missing prefers-reduced-motion rule" >&2
  exit 1
fi

(cd "$ROOT" && for f in scripts/*.js; do node --check "$f"; done && bundle exec jekyll build --config _config.yml)
echo "pre-pr-ui-check: PASS (checked against $DESIGN_FILE)"
