# Handoff

State: green. Verify (typecheck, lint, full pnpm test, selftest) all exit 0; review round 1 `VERDICT: merge-with-followups`, `BLOCKING: 0`.

Plan was unreviewed (unattended run).

Post-verdict fix (unreviewed): the two SKILL.md files now say the switch is shown on the dev profile only.

## Reviewer's non-blocking findings (follow-ups)

1. `docs/primitives.md` "Extensions config" does not list the `record` key, `skills/lantern-sync/scripts/record-mode.mjs` or the `LANTERN_RECORD_MODE` override (the brief did not name primitives.md, so it was not edited).
2. The switch is dev-profile only (same gate as the Ledger view); docs now say so.
3. Local-record facts (`.lantern/local/<branch>.facts`) are not mirrored to the main checkout by `pr`/`carry` like the `.branch` record; the app does not read local facts today.
4. `dismiss <id>` leaves `.lantern/prs/<id>.facts` behind.

Taste: `check-facts` reports a map-only record's facts as missing while `verify` skips map-only records; duplicate ceremony ids are not refused; `RecordMode` is redeclared in the renderer and a test.
