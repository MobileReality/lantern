# PR decision entries

Plan unreviewed (unattended run).

## Tasks

| # | Step | Status | Commit |
|---|---|---|---|
| 1 | Main: read the record's primitives and ADRs from the PR revision, carried on the overlay call | todo | |
| 2 | Renderer: list, open, copy, cite from PR entries | todo | |
| 3 | Fixture and Playwright harness | todo | |
| 4 | Map, PR record, facts | todo | |

## Design

- `lantern-revision.ts`: text of a file and of a folder listing at a revision; disk and revision trees for the existing section and ADR parsers.
- `LanternPrOverlay.entries`: sections, adrs, fallbackKeys, newer (revision not contained in HEAD).
- Renderer: changed entries take the PR's when newer, otherwise disk; `used` takes disk, else PR.
- A PR entry is lent to the Decisions panel only while opened from the review.

## Validation

pnpm typecheck, pnpm lint, touched tests, pnpm test once, pnpm run test:pr-review:e2e

## Non-goals

Codex skill texts, scripts/lantern-bundle.mjs, visual redesign, fetching.
