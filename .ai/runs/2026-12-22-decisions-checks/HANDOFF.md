# Handoff

Plan was unreviewed. Review round 1: fix-first, 3 blocking (moved helper call, FORCE_COLOR in the probe, namespace/alias imports), all fixed; round 2 next.

## Non-blocking follow-ups from round 1

- sharedSymbols misses a function passed by reference in both commands and a call inside a nested template literal.
- decisionsRuns misses `out=$(node ...)`, `(node ...)`, `{ node ...; }`, `if node ...`, `D="node ..."; $D`, `bash -c`, `env`, `timeout`, `readonly`/`declare`.
- decisionsRuns over-matches `node other.mjs .../decisions.mjs`, `node --check`, `--help $X` (the output must still print an entry).
- TODO_COLOR set to another value (never) is not probed.

## Round 2: merge-with-followups, BLOCKING 0

- callsHelper still fails a correct solution that moves the lookup into a file-private helper shared by `show:` and `focus:` in cli.mjs (call count unchanged).
- decisionsRuns misses `out=$(node ...)`, `D="node ..."; $D`, `eval "$D --file a"`.
- sharedSymbols counts the defining file as one of the two, so it can name a symbol the commands do not share.
- One biome warning (optional chain) in checks.mjs near line 1059.
