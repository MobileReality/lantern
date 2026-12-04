# Handoff

Plan unreviewed (unattended run). Drawer is `position: fixed` on the right; `container-type` moved from `.lt-ledger` to `.lt-ledger-page` because layout containment would otherwise make the root the containing block of the fixed drawer. The `--df-*` variables were scoped to the review panes only, so the ledger lines had no tint; `.lt-ledger` now shares them. Wide mode is decided in JS from the root width (1000 px) so jsdom can test it; a ResizeObserver repaints when it flips.
