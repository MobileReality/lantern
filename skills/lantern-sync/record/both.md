# Record rules: both

The pull request's record carries the guide (the diff read as steps, each with its why) and the
Behaviour Ledger facts (one fact per behaviour the change adds, changes or removes). Read this file in
full; it is the only record rules file for this run. `<Skills>` and `<target>` are as in the protocol. The
step numbers are the delegate protocol's: 10 is the `pr` call (step 6 of `lantern-sync`'s delegate flow),
11 the record commit and 13 the final `verify` (its step 8).

## Step 10: what `pr` is given

Add `--guide-file .ai/tmp/guide.json` to the step's `pr` command, next to the order, flow and
description files the protocol writes. Write no `reason.json` and no `--reason`.

- **Refused**: exit 1 with "N of M changed file(s) have no reason" means you wrote no guide: write
  `.ai/tmp/guide.json` (below) and run `pr` again with `--guide-file`.
- **No reasons to write.** The guide carries the why of every change, so `pr` and
  `verify --require-reason` accept a record whose guide covers every hunk in place of `#reason` lines.
  (Only a record with no guide still needs one reason per changed file, in `.ai/tmp/reason.json` by
  `<Skills>/lantern-setup/references/reason.md`; you always write the guide.)
- **A map-only task** has no hunks, so no guide and no facts are written.

### The guide

The diff read as steps instead of files: `.ai/tmp/guide.json`, an object
`{"summary", "risk": {"level", "why"}, "steps": [{"title", "why", "careful", "hunks"}]}`.
`verify --require-guide` is red unless every hunk of `git diff -U0 <target>...HEAD` (outside `.lantern/`)
is in exactly one step, so write it from that diff. What makes it good:

- 1 to 8 steps, in reading order, foundations first: types and the core rule, then the code that
  uses it, then wiring and UI, then tests, then docs and generated files.
- A step is a meaning ("a todo can be renamed"), never a file: one file may be split across steps,
  and one step may gather hunks of several files.
- `why` is at most two sentences (240 characters): why a reader needs this step, not what the lines do.
- `careful: true` only where a reader must think: logic, money, security, contracts. Trivial glue,
  renames, config and tests that mirror the code are `careful: false` (skim).
- `hunks`: a changed path (the whole file, the only way to cover a rename or a binary file) or
  `{"path", "side": "new", "start", "end"}` for a range of new lines (`"side": "old"` for a pure deletion).
  A hunk you list twice, or one that matches nothing, fails `verify`. `risk.level` is `low`, `medium` or `high`.
- `crucial` (optional): `[{"path", "why"}]`, each `why` one sentence saying what joins up there (`#crucial` lines; `lantern-setup`'s `references/format.md`). A crucial file is one where the PR's parts join up (it wires together the services, utilities or components the PR adds or changes) and that needs a closer explanation than the rest; one is enough, none is fine, and never decide by counting files or lines.
- Every map relation from a crucial file to another file the PR lists carries a one-sentence label (the relation label text in `.lantern/lang/<primary>/`) saying what that part does for the crucial file; `verify --require-guide` checks it.

Example:

```json
{"summary": "A todo can be renamed, and the list shows the new text at once.",
 "risk": {"level": "low", "why": "One new pure function; no stored data changes."},
 "steps": [
   {"title": "The rename rule", "why": "Everything else calls this. It must leave the other todos untouched.", "careful": true,
    "hunks": [{"path": "src/todos.ts", "side": "new", "start": 40, "end": 47}]},
   {"title": "Rename in the list and its test", "why": "Wires the rule to the input and proves it.", "careful": false,
    "hunks": ["src/list.ts", "test/todos.test.ts"]}
 ]}
```

After any new commit, update guide.json so every hunk of the new diff is in one step (line ranges
move), and run `pr` again with it.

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

`verify` demands the record, a reason or the guide's coverage for every changed file, the order, the
flow, the guide (`--require-guide`: every hunk in exactly one step, every crucial relation labelled)
and the facts. A hunk missing from the guide, or a missing or stale facts file, is red: fix it
(`pr` and `facts` again), then Re-entry.

## Re-entry

Every run of step 10 carries `--guide-file` again and is followed by `facts`.

## At handover (the orchestrator)

The map gate's `--require-reason` makes a changed file without a reason a red result, unless the
record's guide covers every hunk: then the guide's step titles and `why` lines are the reasons and the
delegate writes no `reason.json`. A record with no guide still needs a `#reason` per file. Read the
guide's `why` lines as part of reading the diff: one that restates the diff ("updated the parser") is
not one; send it back.

`--require-guide` checks the guide (`#guide`, `#risk` and `#gstep` lines, the steps the Lantern app
shows in the pull request review in place of the file list; it also fails a hunk in no step or in two):
read it too. A good guide has one to eight steps in reading order, foundations first (types and core
logic, then callers, UI, tests), each step a meaning ("the new rule", "the screen that uses it"), a
`why` of at most two sentences that says why the step matters and not what the lines are, `careful`
only where a reader must think (logic, money, security, contracts) and the rest `skim`. Read the
guide's `crucial` files and their sentences the same way. A crucial file is one where the PR's parts join up (it wires together the services, utilities or components the PR adds or changes) and that needs a closer explanation than the rest; one is enough, none is fine, and never decide by counting files or lines. A crucial file that is boilerplate, or a sentence that narrates the diff, goes back; so does a relation from a crucial file to another listed file with no one-sentence label (`--require-guide` checks it). A guide that is one step holding every file of a change of several files, steps in alphabetical or file order, a `why` that
narrates the diff, or `careful` on everything goes back.

`--require-pr` also demands the facts (`.lantern/prs/<id>.facts`, or the local facts beside a local
record). Read them like the guide: each `say` a behaviour in plain words, each `why` a reason and not
a restatement, code anchors on the lines that make it true, `partial` where no test reaches it; facts
that narrate the diff go back. The gate's output names the mode in a `record-mode:` line.
