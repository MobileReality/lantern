# Plan: adapt the repo to the npm-minor-and-patch bump

## Tasks
| # | Step | Status |
|---|---|---|
| 1 | Regenerate the file icon manifest (pnpm icons:update) | done |
| 2 | Update THIRD_PARTY_NOTICES.md to vscode-jsonrpc 10.0.2 and electron 45.7.0 | done |
| 3 | Dispatch PointerEvent with pointerId 1 in the two drag tests | done |

## Validation
pnpm run typecheck, pnpm run lint, pnpm test, pnpm run compile

## Non-goals
No dependency, package.json, lockfile or src/renderer code changes.
