# Record rules: flow

The pull request's record carries a guide: the diff read as steps, each with its why. Read this file in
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
- **A map-only task** has no hunks, so no guide is needed or written.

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

## Step 11: the record commit

Stage `.lantern/prs/<id>.pr` and nothing else: `git add .lantern/prs/<id>.pr`.

## Step 13: verify

`verify` demands the record, a reason or the guide's coverage for every changed file, the order, the
flow and the guide (`--require-guide`: every hunk in exactly one step, every crucial relation
labelled). A hunk missing from the guide is red: fix the guide, then Re-entry.

## Re-entry

Every run of step 10 carries `--guide-file` again. Nothing follows `pr`.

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
