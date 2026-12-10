# Handoff

Done: all four fixes, three review rounds, last verdict `merge`, BLOCKING 0.

Non-blocking follow-ups from the reviews:
- The merge chain is keyed on the PR number alone: two unrelated merges called #N in one history (a repo moved between hosts with restarted numbering) would be joined. Comparing the branch name in the subject would guard it.
- A multi-line call statement (`legacy({` ... `});`) still counts as a definition.
- Definitions written with a leading return type (Java, C#), `pub(crate) fn`, `pub const fn` are not recognised; a dynamic `import(...)` at the start of a line opens an import block until a blank line.
- A file added by one merge and removed by a later one keeps the last merge's numbers in the stats next to an empty diff only when the net diff is empty; the stats entry is now dropped.
