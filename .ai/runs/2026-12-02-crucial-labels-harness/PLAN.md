# Plan: crucial file labels in the delegate harness

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | fake delegate changes three files, marks cli.mjs crucial with labelled relations, new no-label mode | done | pending |
| 2 | checks.mjs crucial-labels check reusing the verify output, wired into verify.mjs | done | pending |
| 3 | one line in lantern-sync SKILL.md, tests, Lantern map | in progress | |

## Validation

pnpm run typecheck, pnpm run lint, pnpm test, pnpm run skill-test lantern-delegate (default and --fake no-label)

## Non-goals

No change to sync.mjs, prguide.mjs, parsers, renderer, docs/primitives.md.
