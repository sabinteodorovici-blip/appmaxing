#!/usr/bin/env bash
# Porneste serverul MCP AppMaxing pe stdio, din orice folder (pentru Claude Desktop / Claude Code).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
exec "$ROOT/node_modules/.bin/tsx" --tsconfig "$ROOT/tsconfig.json" "$ROOT/mcp/index.ts"
