# Remove the two explain features

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Move what local-reasons uses to `one-shot.ts`, with its tests | planned | |
| 2 | Remove the per-file explanation panel (main, shared, renderer, IPC, preload, CSS) | planned | |
| 3 | Remove the Explain window, the popout kind and the explains folder code | planned | |
| 4 | Retire the explain key bindings softly, trim tests and fixtures | planned | |
| 5 | Remove dompurify, fix docs and CHANGELOG | planned | |
| 6 | Lantern map and PR record | planned | |

## Validation

`pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:graph:typecheck`, `pnpm run compile`, the goal-level grep of the brief.

## Non-goals

Fix-request and review-comment intents, plan questions, `language.explainers` (kept), users' files on disk, `test/helpers/`, `.github/`, `vitest.config.ts`.
