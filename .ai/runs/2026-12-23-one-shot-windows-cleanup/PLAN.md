## Tasks

| Step | Task | Status | Commit |
|---|---|---|---|
| 1 | Remove the temp folder in test/one-shot.test.ts with removeTmp (retrying, awaited) | todo | |
| 2 | Map update: the test file, package.json, website/package.json, codeql.yml | todo | |

## Goal

Stop the Windows EBUSY in test/one-shot.test.ts and heal three stale records left by #222, #223, #224.

## Non-goals

No change to src/main, dependencies, timeouts, CI retries or other test files.

## Validation

pnpm install --frozen-lockfile --ignore-scripts; pnpm typecheck; pnpm lint; vitest test/one-shot.test.ts repeated; pnpm test once.
