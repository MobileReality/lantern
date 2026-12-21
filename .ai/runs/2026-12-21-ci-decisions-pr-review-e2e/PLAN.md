# Plan: Decisions panel and PR review e2e in CI

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Two e2e steps in ci.yml, pin them in ci-workflow test, update docs | done | see log |

## Validation

pnpm typecheck, pnpm run test:graph:typecheck, pnpm lint, vitest test/ci-workflow.test.ts test/workflow-hygiene.test.ts, test:decisions:e2e, test:pr-review:e2e

## Non-goals

App code, skills, other jobs, timeout change.
