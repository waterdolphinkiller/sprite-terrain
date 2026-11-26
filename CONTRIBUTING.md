# Contributing to SpriteTerrain

Thanks for your interest in contributing to **SpriteTerrain**!

## Local Setup
No external build step is required to run the Studio, CLI, MCP Server, or tests (Node.js 18+):

```bash
# Run automated Core, CLI & MCP test suite
node tests/verify_core.mjs

# Test the CLI generator
node packages/cli/bin/spriteterrain.mjs generate --seed 73104 --size 40x24 --tile 32 --out ./export

# Open the zero-build Web Studio
open index.html
```

## Pull Request Guidelines
1. Keep runtime dependencies at zero for `packages/core`, `packages/cli`, and `packages/mcp-server`.
2. Add or update assertions in `tests/verify_core.mjs` for any exporter or bitmask changes.
3. Ensure `node tests/verify_core.mjs` passes cleanly before opening a PR.
