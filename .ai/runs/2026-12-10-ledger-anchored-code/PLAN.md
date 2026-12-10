# Plan: Ledger opens the code a fact is about

## Validation
- `pnpm run typecheck`, `pnpm lint`, `pnpm test`

## Tasks

| # | Step | Status | Commit |
|---|------|--------|--------|
| 1 | Merged more than once: keep every merge of a PR, span per file in diff, stats and file text | pending | |
| 2 | Spans: multi-line signatures, TS modifiers, prefer changed lines over imports | pending | |
| 3 | Removed files: resolve anchor on old text, show removed lines in drawer and Diff | pending | |
| 4 | Partial diff flag from main, Ledger reads real text, never claims absent when not loaded | pending | |
| 5 | CHANGELOG, Lantern map and PR record | pending | |

## Non-goals
- No change to the `.facts` format, to `skills/lantern-sync/**`, to the drawer look and layout.
- No version bump, no release.

## Design notes
- Merges of one PR id: strong merge commits whose subject names the PR, oldest first. Facts stay on the latest merge.
- Per file: before = first parent of the first merge that touched the file, after = the last merge that touched it.
  A file touched by two merges with foreign changes between them shows the whole span, foreign changes included.
