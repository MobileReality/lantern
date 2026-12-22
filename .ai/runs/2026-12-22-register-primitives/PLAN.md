## Tasks

| Step | What | Status | Commit |
|---|---|---|---|
| 1 | Skill texts: registering duty, review-request watch, Read tool for reviewers, Context names all entries; tests | todo | |
| 2 | Lantern map and PR record | todo | |

## Goal
An agent registers a new shared capability as a primitive without being told to.

## Non-goals
No script or gate; no change under scripts/e2e-delegate/; no live run; no installed copies.

## Validation
pnpm typecheck; pnpm run test:graph:typecheck; pnpm lint; pnpm test (once, at the end).

## Covering entries
decisions.mjs on the changed files: test-worlds, commit-identity, delegate-permissions, edit-targets, extensions-config, host-skill-call, pr-delivery-choice, record-mode-setting, skill-test; ADR primitives-live-in-the-map. None is contradicted by a text change.
