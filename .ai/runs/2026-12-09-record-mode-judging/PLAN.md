# Plan: judge a delegate by the record mode it was given

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | check-skill-use takes the mode from the run's own status line; verify takes --record-mode | done | pending |
| 2 | Docs: lantern-sync SKILL, delegate README, SKILL and protocol, primitives entries | done | pending |
| 3 | Tests for both | done | pending |
| 4 | Map update | todo | |

## Validation

pnpm run typecheck, pnpm run lint, pnpm test, node skills/lantern-sync/scripts/selftest.mjs, pnpm run skill-test -- lantern-delegate

## Non-goals

What each mode demands, the .facts format, dismiss and local-record mirroring, src/. The plan was unreviewed (unattended).
