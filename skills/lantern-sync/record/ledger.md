# Record rules: ledger

The pull request's record carries a reason for every changed file and the Behaviour Ledger facts: one
fact per behaviour the change adds, changes or removes. It carries no guide. Read this file in full; it
is the only record rules file for this run. `<Skills>` and `<target>` are as in the protocol. The step
numbers are the delegate protocol's: 10 is the `pr` call (step 6 of `lantern-sync`'s delegate flow),
11 the record commit and 13 the final `verify` (its step 8).

## Step 10: what `pr` is given

Write no guide. Run the step's `pr` command without `--guide-file` and with
`--reason-file .ai/tmp/reason.json`, one reason per changed file by
`<Skills>/lantern-setup/references/reason.md`, next to the order, flow and description files the
protocol writes.

- **Refused**: exit 1 with "N of M changed file(s) have no reason" means a file lacks its reason: add
  it to `.ai/tmp/reason.json` and run `pr` again.
- **A map-only task** has no changed files, so no reasons and no facts are written.

### The facts

After step 10's `pr`, write `.ai/tmp/facts.json` by `<Skills>/lantern-sync/references/facts.md`: one fact
per behaviour the change adds, changes or removes: `say` and `why` always, `was` on a changed one, the
block, reason, decider and scope that fit, a code anchor on the changed lines that make it true (a
symbol whose line and the block it opens are unchanged, or one that only appears in an import, is refused:
anchor the changed function, constant or a changed line, not a call inside it, or use `@context` for unchanged code), a
test anchor where a test proves it, `partial` with its `gap` where nothing does. Every changed file
outside `.lantern/` must be anchored: a file that carries behaviour (a type or a module import a fact
needs) is an extra anchor on the fact it serves, and only a file with no behaviour goes into a ceremony.
A path with a space, a tab or a `#` cannot be an anchor and is exempt. Facts cover behaviour, not one fact per file. Then:

```bash
node <Skills>/lantern-sync/scripts/sync.mjs facts --base <target> --branch <type>/<slug> --facts-file .ai/tmp/facts.json
```

Exit 2 names each problem: fix the JSON and run it again. Exit 1 means the record is missing or behind
`#head`: run `pr` first. Every re-run of step 10 is followed by this `facts` call.

## Step 11: the record commit

Stage both files: `git add .lantern/prs/<id>.pr .lantern/prs/<id>.facts` (only the `.pr` file for a
map-only task, which has no facts).

## Step 13: verify

`verify` demands the record, the reasons, the order, the flow and the facts; `--require-guide` demands
nothing, since there is no guide. A missing or stale facts file is red: run `pr` and `facts` again,
then Re-entry.

## Re-entry

Every run of step 10 carries `--reason-file` and is followed by `facts`.

## At handover (the orchestrator)

`--require-reason` makes a changed file without a reason a red result, and with no guide every file
needs its `#reason`. Read the reasons as part of reading the diff: one that restates the diff
("updated the parser") is not one; send it back. `--require-guide` demands nothing.

`--require-pr` also demands the facts (`.lantern/prs/<id>.facts`, or the local facts beside a local
record). Read them like the reasons: each `say` a behaviour in plain words, each `why` a reason and not
a restatement, code anchors on the lines that make it true, `partial` where no test reaches it; facts
that narrate the diff go back. The gate's output names the mode in a `record-mode:` line.
