# Fix what the second live --decisions run showed

Plan not reviewed (unattended). Base: feat/primitives-and-adr. No local-loop branch.

## Tasks

| # | step | status | commit |
|---|---|---|---|
| 1 | delegate instruction: protocol, delegate SKILL and brief template, lantern-primitives | todo | |
| 2 | decisionsRuns: shell variables, eval, backslash paths | todo | |
| 3 | update scenario: second command, TODO_COLOR rule, shared-capability evidence, fixtures, README | todo | |
| 4 | map, review, PR | todo | |

## Decisions

- The update task gets an existing second command (peek.mjs) and a project-specific colour switch (TODO_COLOR), so a correct solution needs one function both commands share; util.styleText cannot satisfy it alone.
- Evidence: a new symbol used from more than one source file, a same-file wrapper passing its callers on; an added or expanded entry must cite one.
- peek.mjs takes a number and item texts, so there is no command parsing to extract (which would lower the positionToIndex call count).

## Validation

pnpm typecheck; pnpm run test:graph:typecheck; pnpm lint; node scripts/e2e-delegate/run.mjs --decisions --dry-run; targeted vitest; one full pnpm test at the end.

## Non-goals

Live e2e run, new scenarios.
