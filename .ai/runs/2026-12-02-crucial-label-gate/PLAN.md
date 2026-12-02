# Plan

Item s2.1: `verify --require-guide` fails when a #crucial file has an unlabelled relation to a file the record lists.

1. `crucialLabelProblems` in skills/lantern-sync/scripts/sync.mjs, called after the guide coverage check.
2. Tests in test/lantern-sync-guide.test.ts: round-trip of #crucial, red then green on a label, no crucial = unaffected.
3. Verify, review, map, PR.
