# Plan: move docs/primitives.md into the map (s5.3)

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | Import every entry as prim, texts in lang/en | done |
| 2 | Point CLAUDE.md and docs/architecture.md at the section, delete docs/primitives.md | done |
| 3 | Typecheck, pnpm test, review | pending |
| 4 | Map update, PR, record | pending |

## Validation

pnpm run typecheck; pnpm test; validate.mjs . --settled

## Non-goals

Skills' text, src/, formats.
