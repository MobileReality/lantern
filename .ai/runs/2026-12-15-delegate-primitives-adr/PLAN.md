# Plan: delegates carry and report primitives and ADRs (s5.1)

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | Fake delegate: fixture prim, `--primitive used:<id>`, unknown-primitive mode | done |
| 2 | e2e check `primitive-recorded` wired into verify.mjs, README row | done |
| 3 | Skills: SKILL.md, protocol.md, complex SKILL.md | done |
| 4 | Test for the unknown-primitive mode | done |

## Validation

pnpm run typecheck; pnpm test; pnpm run skill-test -- lantern-delegate (all deliveries, plus --fake unknown-primitive)

## Non-goals

decisions.mjs, sync.mjs, formats, src/, docs/primitives.md, CLAUDE.md, lantern-setup.
