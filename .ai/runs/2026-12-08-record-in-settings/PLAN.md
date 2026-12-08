# Plan: move the pull request record switch to Settings

Plan unreviewed (unattended run).

## Validation
- pnpm run typecheck, pnpm run lint, pnpm test, node skills/lantern-sync/scripts/selftest.mjs

## Tasks
| Step | Status |
|---|---|
| Panel in Settings (record-panel.ts), editor hook for an unavailable panel | done |
| Remove the section from the Skills dialog, move the messages | done |
| Tests: Settings section, Skills dialog without it | done |
| Skill docs name Settings and the new labels | done |
| Map and record | pending |

## Non-goals
Stored key, values, record-mode.mjs, sync.mjs, rules files, Ledger renderer.
