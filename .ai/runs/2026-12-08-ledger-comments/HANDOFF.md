# Handoff

Plan was unreviewed (unattended run).

State: code and tests written; waiting on the full `pnpm test`, the reviewer and the Lantern map.

Design in one paragraph: a comment gets an optional `place` (group, fact, diff, drawer). Group and fact comments use the pseudo path `Ledger`; diff and drawer comments keep the real file path and range. The review and the Ledger share one store per pull request through `createFixStores`. The Ledger draws group and fact comments in slots and diff and drawer comments through the review's layer and gutter with a Ledger row shape.

Blockers: none.
