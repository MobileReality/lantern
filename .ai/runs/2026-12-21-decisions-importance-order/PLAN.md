# Plan: Decisions panel ordered by importance and group

Plan unreviewed (unattended run).

## Validation

- `pnpm typecheck`
- `pnpm lint`
- `pnpm exec vitest run test/lantern-decisions-panel.test.ts test/lantern-decisions-order.test.ts`
- `pnpm run test:decisions:e2e`
- one full `pnpm test`, alone, at the end

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | e2e spec by kind, level and group; fails on the base | done | |
| 2 | bands (core, groups, other, adr, notprim), ADR order, importance filter, empty causes, sticky headings, narrow rules | todo | |
| 3 | unit tests | todo | |
| 4 | screenshots | todo | |
| 5 | Lantern map and PR record | todo | |

## Decisions

- Bands: core, groups in declared order, Other (or Primitives when no group exists), Decisions, Not primitives. A map with no core and no groups keeps today's order (Decisions, Primitives, Not primitives).
- Importance filter narrows primitives only: with a level chosen, Decisions and Not primitives are disabled; with Decisions or Not primitives chosen, the level chips are disabled.
- Group headings are sticky under the filter bar (measured offset); no collapsing.

## Non-goals

DSL, loaders, validator, skills, the primitives section, Copy text, other panels.
