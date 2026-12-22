# Shallow clone: merged pull requests must not read as declined

Unreviewed plan (unattended run). Base `main` at ece22de5.

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | App: in a shallow repo, a branch-gone PR whose record is in an origin base tree is merged; history-dependent caches follow the shallow boundary | todo | |
| 2 | Skill side (`plan-git.mjs`) and `format.md` say the same | todo | |

## Validation

`pnpm typecheck`, `pnpm run test:graph:typecheck`, `pnpm lint`, `pnpm test`.

## Non-goals

No fetch or unshallow for the user, no setting, no stored state, no CI change, no renderer change.
