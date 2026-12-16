# Handoff — fix-flaky-load-tests

**Updated:** 2026-12-16T11:20:00Z
**Branch:** worktree-agent-a278d8ca49eca523b (pushed as fix/flaky-load-tests, no PR)
**Current step:** stopped before the Lantern map and the PR

## What just happened

- Base: two concurrent full suites, 5 runs, at least one of the six files failed in 5 of 5 runs (8 of 10 suites).
- Branch: 5 runs on commit ce5abcb1, at least one of the six failed in 3 of 5 runs (3 of 10 suites). The goal (5 of 5) is not met.
- Last review round: VERDICT merge-with-followups, BLOCKING 0, on f15a20c0. The 5 branch runs were made before the review fixes (f15a20c0), which were not run under the two-suite load: the auto-mode check refused a further reproduction run.
- A full suite alone exits 0 (second run); the first alone run failed once in test/cli-script.test.ts (a 1 s `vi.waitFor` on a detached child), which is not one of the six.

## Next concrete action

- Decide whether to open the PR as a partial improvement, or look for a further cause. The failures left are single stalls of 15 s to 190 s in sync fs or sync git calls, while swap was 13.5 of 14 GB used and ESET Endpoint Security was scanning process starts and file writes.
- Then run lantern-sync finish (files: scripts/lantern-bundle.mjs, test/helpers/git-repo.ts, test/support/bundle-fixtures.ts, test/skill-test-harness.test.ts, test/lantern-bundle-switched-off.test.ts, test/lantern-bundle.test.ts), the PR, and remove this run folder.

## Reviewer follow-ups (non-blocking)

- docs/primitives.md "Test worlds" does not name `copyTemplateFolder`.
- `selftest!` in test/skill-test-harness.test.ts is a non-null assertion warning; a `find` that throws would be clearer.
- Nothing tests the harness's own `syncSelftest` wrapper any more (slices.mjs); a unit test against a stub script would close that.
- test/permission-consent.test.ts and test/cli-script.test.ts failed once each under load, same family, outside the six.

## Blockers

- The goal-level check (5 of 5) is not met.
