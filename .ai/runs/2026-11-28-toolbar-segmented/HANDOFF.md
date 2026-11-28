# Handoff

Plan unreviewed (unattended delegate run).

## State
Code done, Verify green locally. Next: reviewer, then Lantern map and local record.

## Decisions the brief left open
- Overview stays a drawer on the left of the grid; only its toggle moved to the right-edge panels group.
- Overview exists only where the Macro view exists (its content is the macro overview); a small map without Macro has no Overview.
- The guide has no toolbar control today (it replaces the file list when a PR has one), so nothing was added for it.
- The PR changes marking only affects Macro, so its switch shows only in Macro with a PR, inside a `#<id>` PR context group.
- Overview and a section overlay are one panel at a time.
- Overview label message is now "Project overview" (was "Macro view overview"); the toggle text stays "Overview", the tooltip says "Close overview" when open.

## Blockers
None.

## Review (round 1): merge-with-followups, BLOCKING 0
- `--lt-glow-soft` reported as undefined in the toolbar. Contested: lantern.css defines it on `.lt-panel`, which wraps the Lantern root in the app.
- New reader-facing strings are English literals ("Mark changes", "Pull request #id", "Panels"); move them into the message catalogue with the older view labels.
- lanternview.ts keeps growing past 1600 lines (older debt).
- Taste: escape `label` in `segmentHtml` too; the drawer covers about 20px of the reading pane's empty-state text at 1440px.
