# Codex gets lantern-primitives and lantern-adr

Base: origin/main (0921eab3). Branch: feat/codex-primitives-adr. Unattended; plan unreviewed.

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Failing tests: Codex install, preflight, referenced paths | todo | |
| 2 | Add both skills to the Codex list and the preflight | todo | |
| 3 | Provider-neutral SKILL.md and READMEs; three Codex guides | todo | |
| 4 | Help, docs, changelog | todo | |
| 5 | Dry run, full verify, review, map, record, PR | todo | |

## Validation

pnpm typecheck; pnpm lint; touched test files; pnpm test once; sync.mjs verify.

## Non-goals

Other skills for Codex, in-app provider choice, map format scripts, review UI, lantern-proverlay.ts.

## Decisions

- Codex preflight warns (does not fail) when lantern-primitives or lantern-adr is missing: a project
  whose skills Lantern has not updated yet must not be blocked.
