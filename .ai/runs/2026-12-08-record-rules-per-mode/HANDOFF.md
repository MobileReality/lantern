# Handoff

Plan unreviewed (unattended run). Rules files live in `skills/lantern-sync/record/` (flow, ledger, both).
Order, flow and description stay in `protocol.md` step 10 since every mode writes them the same way.

Review: round 1 fix-first (open-PR recipe in lantern-sync/SKILL.md), fixed; round 2 merge-with-followups, BLOCKING 0.

Non-blocking follow-ups from round 2:
- check-skill-use reads the mode when it runs, not when the delegate ran; taking the `record-rules:` path from the `status` output in the transcript would survive a changed setting. It does not require the read to come after `status`.
- `lantern-sync/SKILL.md` step 6 still says "a reason ... or a guide" for a person using lantern-sync directly, while `record/flow.md` says to always write the guide (as the delegate protocol always did).
- `skills/lantern-delegate/README.md:59` still says "the PR record with its reasons, order and flow".
- Fixed after the verdict, unreviewed: `scripts/e2e-delegate/checks.mjs` passes the record mode reader to `checkPaths` (the first follow-up of the review).
