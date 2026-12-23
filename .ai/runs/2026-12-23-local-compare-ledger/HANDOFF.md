# Handoff

The plan was unreviewed (unattended run).

Decisions:
- A broken or too large .facts shows the numbered PR's error only when the .branch record matches the comparison's branch and head; its own #branch/#head cannot be read, so they are not checked.
- An unreadable --compare is reported by the app (one place for both CLI scripts and direct launches), not by duplicating the ref rules in sh and cmd.
- The Ledger host re-reads by revision only for local ids; numbered PRs are asked once, as before.

Open gaps (report, not fixed): the REF character rule; records are per checkout; no comparison view in a project without a map; reload only on window focus or an app run; a second CLI launch while the window is still loading can lose the selection.
