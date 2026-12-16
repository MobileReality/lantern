# Plan

Plan unreviewed (unattended run).

1. Replace `selftest!` with a throwing `findSelftest()` helper in `test/skill-test-harness.test.ts`.
2. Mock `runScript` from `fixtures.mjs` (delegating to the original except for `selftest.mjs`) and test the `syncSelftest` wrapper: pass, non-zero exit, missing success line.
3. Mutation-check the wrapper, run Verify, one full `pnpm test`.
