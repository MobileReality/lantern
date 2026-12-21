# Plan: primitive importance and groups

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Grammar in sections.mjs: group, core|niche, in:<group>, errors and warnings | done | pending |
| 2 | decisions.mjs prints importance and group, ranks core first | done | pending |
| 3 | App constants, types and loader (unknown group or word never drops the section) | done | pending |
| 4 | Tests that fail on the base, parity of constants | done | pending |
| 5 | Skills text: format.md, lantern-primitives, lantern-adr, adr-format | done | pending |
| 6 | Classify this repo's primitives section | done | pending |
| 7 | Map update, record, verify | todo | |

## Validation

- `pnpm typecheck`, `pnpm lint`
- targeted vitest files, then one full `pnpm test`
- `node skills/lantern-setup/scripts/validate.mjs . --settled`

## Non-goals

- Decisions panel looks or order (`src/renderer/**`)
- Rewriting, merging, adding or removing primitives or editing their texts
- Importance on ADRs, usage counts
