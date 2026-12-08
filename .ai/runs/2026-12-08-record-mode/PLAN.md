# Record mode: flow, ledger or both

Plan unreviewed (unattended delegate run).

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | `skills/lantern-sync/scripts/record-mode.mjs`: read `record` from `~/.claude/lantern-extensions.json` (default flow, loud on invalid, `LANTERN_RECORD_MODE` override for one run) | done |
| 2 | `skills/lantern-sync/scripts/facts.mjs`: the app's .facts parser rules in JS, writer from JSON, semantic checks (why, roles, code anchors in the diff, symbols) | done |
| 3 | `sync.mjs`: `facts` and `check-facts`; `status` prints the mode; `verify` drops `--require-guide` under ledger and adds the facts to `--require-pr` under ledger/both | done |
| 4 | App: `recordMode` in the extensions panel, `saveRecordMode`, IPC `extensions:recordMode`, preload, the switch in the Lantern skills tab (dev profile only, like the Ledger view) | done |
| 5 | Docs: protocol.md, lantern-delegate SKILL.md map gate, lantern-sync SKILL.md + references/facts.md; `.ai/tmp/facts.json` in EDIT_TARGETS | done |
| 6 | Tests: helper, facts parity with the app parser, verify per mode, app round trip, renderer switch; selftest section; vitest and skill-test pin flow | done |

## Validation

- `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run lint`, `pnpm test`
- `node skills/lantern-sync/scripts/selftest.mjs`

## Decisions

- verify reads the mode itself; the gate command is the same in every mode.
- Under ledger the reasons replace the guide (no guide, `--reason-file`); flow and order stay required.
- Only code anchors must be in the diff; test/doc/context anchors may name any file of the branch.
- `#why` is required by the skill (stricter than the app parser, as the brief asks).
- The setting is shown only on the dev profile, the same gate the Ledger view has.

## Non-goals

- No change to the Ledger renderer or the app parser; no per-project override.
