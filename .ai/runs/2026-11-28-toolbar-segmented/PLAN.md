# Toolbar: segmented views, panel toggles (variant `segmented`)

## Tasks

| # | Step | Status | Commit |
|---|------|--------|--------|
| 1 | Toolbar builders (`lanterntoolbar.ts`): segmented view switch, PR context with the marking switch, panel toggle | done | (code commit) |
| 2 | Macro bar uses the segmented switch; Flow is a PR segment with its reason/note beside the track | done | (code commit) |
| 3 | Overview toggle moves to a right-edge panels group with the sections; icons per panel | done | (code commit) |
| 4 | Overview reachable from every view: macro data loads on demand, a pick in it switches to Macro | done | (code commit) |
| 5 | Overview and a section are one panel at a time | done | (code commit) |
| 6 | Tests: unit updates where markup moved, new e2e `toolbar-overview.spec.ts` (Files and Flow) | done | (code commit) |
| 7 | Lantern map update and local record | pending | |

## Validation

pnpm run typecheck; pnpm run lint; pnpm test; pnpm run test:pr-review:e2e; pnpm run test:graph:e2e
(also run: test:graph:macro:e2e, test:graph:typecheck)

## Non-goals

Guide pane, review diff, Macro map, Flow content, section contents. `src/main/`, `skills/`, `docs/primitives.md`.
