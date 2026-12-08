# Plan: record rules per mode

Goal: the record-mode setting changes the instructions a delegate and an orchestrator receive.

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | One rules file per mode in `skills/lantern-sync/record/`, `record-rules.mjs`, `status` prints `record-rules:` | done | |
| 2 | `protocol.md` and the two `SKILL.md` files lose every mode branch and point at the rules file | done | |
| 3 | `check-skill-use.mjs` (delegate) demands the current mode's file in full and flags another mode's | done | |
| 4 | Tests, selftest, permissions sources | done | |
| 5 | Lantern map and PR record | open | |

## Validation

`pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `node skills/lantern-sync/scripts/selftest.mjs`, `pnpm run skill-test -- lantern-delegate`.

## Non-goals

`verify` semantics, the `.facts` format, the app setting UI, the Ledger renderer.
