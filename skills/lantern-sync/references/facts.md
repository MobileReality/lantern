# Behaviour Ledger facts

Written only when the record mode is `ledger` or `both` (`sync.mjs status` prints `record-mode: <mode>`).
The facts say what the change does to the product's behaviour, one sentence each, so a reviewer reads
the behaviour first and the code under it. The Lantern app's Ledger view reads them from
`.lantern/prs/<id>.facts`; a branch with no pull request keeps them beside its local record, in
`.lantern/local/`, never committed.

## The input

Write `.ai/tmp/facts.json` with the Write tool, then run
`node <Skills>/lantern-sync/scripts/sync.mjs facts --base <target> --branch <type>/<slug> --facts-file .ai/tmp/facts.json`
after `sync.mjs pr` (the facts take the record's id, branch and `#head`). It checks everything below,
writes nothing on a problem (exit 2, each problem named), and `check-facts` re-checks the file on disk.

```json
{"purpose": "A todo can be renamed, and the list shows the new text at once.",
 "facts": [
   {"id": "rename.keeps-others", "change": "+", "block": "rules", "reason": "domain", "decided": "ticket", "scope": "app",
    "say": "Renaming a todo changes only that todo's text; the others keep theirs.",
    "why": "The ticket asks for a rename that never touches the rest of the list.",
    "anchors": [{"path": "src/todos.ts", "symbol": "renameTodo"},
                {"role": "test", "path": "test/todos.test.ts", "symbol": "\"leaves the other todos alone\""}]}
 ],
 "ceremony": [{"id": "test-helpers", "say": "Test helpers renamed to match.", "anchors": [{"role": "test", "path": "test/helpers.ts"}]}]}
```

## One fact

- **`say`** (required): the behaviour after the change, in plain words a user or caller would recognise,
  at most 400 characters. One behaviour per fact; never a file or function name in the sentence.
- **`was`**: the behaviour before. Required when `change` is `~`; useful for `-`.
- **`why`** (required): why it is this way: the ticket's goal, the decision and who made it, the
  constraint. Not a restatement of `say`.
- **`change`**: `+` a new behaviour, `~` a changed one, `-` one that is gone.
- **`block`**: where the behaviour lives. `contract` (an interface others call: API, CLI, IPC, file
  format), `rules` (a decision the code makes), `state` (what is kept and how it moves), `data` (shape
  or meaning of stored or sent data), `effects` (side effects: processes, files, network, UI changes),
  `errors` (what fails and how it is reported), `config` (settings, flags, CI, build), `dependencies`
  (libraries, tools, platform paths).
- **`reason`**: why the fact exists. `domain` (the product needs it), `decision` (a choice among
  options), `safety` (protects data, processes or people), `performance`, `compat` (keeps something
  working on a platform, version or older data).
- **`decided`**: who decided it. `ticket` (the brief or ticket says so), `agent` (you chose it),
  `convention` (a project rule or linked convention), `framework` (the library or platform forces it).
  `"guess": true` writes `agent?`: you are not sure who decided.
- **`scope`**: `app`, `skills`, `ci`, `tests`, `tooling` or `docs`.
- **`partial`** with **`gap`**: the fact is only partly backed (no test reaches it, part of it is a
  reading of the code); `gap` names what is not proven.
- **`id`**: short, dotted, unique in the file (`rename.keeps-others`).

## Anchors

Every fact has at least one **code** anchor (`{"path", "symbol"}`, no role) on a file this pull request
changes: the code that makes the behaviour true. Other roles are evidence: `test` (the test that proves
it), `doc` (documentation that states it), `context` (code the behaviour relies on that the change did
not touch). Only code anchors must be in the diff; every other anchor names a file in the diff or in the
branch.

`symbol` is optional (none means the whole file). A bare name (`renameTodo`) must appear as a word in the
file; a quoted text (`"\"leaves the other todos alone\""`) must appear in one line of it. A removed file
is read at the merge base. Paths have no space and no `#`.

A code anchor is accepted when the symbol's own line is added, or the block that starts at that line (a
function with its signature and body, a constant) holds an added or removed line. It is refused when every
occurrence is an import, or when no occurrence qualifies: an unchanged call, parameter or quoted line
inside a changed function is refused, so anchor the function itself or a changed line, and use `@context`
for unchanged code the change relies on. A symbol that is only in the old text of a file that still exists
(the change removed it) is accepted; the app shows its removed lines. A file whose only changes are imports
or re-exports can be anchored by any symbol in it.

A **ceremony** groups the changed files that carry no behaviour (renames, moved code, test plumbing):
an `id`, a `say` and its anchors, with no block, reason or decider.

## What makes them good

Facts cover behaviour, not one fact per file; but the record accounts for every file the change touches.
Every changed file (added, modified, removed or the old path of a rename, outside `.lantern/`) must be
anchored by at least one fact or ceremony, or `facts` refuses and `check-facts` is RED, naming the file
(`<path>: changed but anchored by no fact or ceremony`). A file that carries behaviour goes on the fact it
serves, as an extra anchor on that fact: a type the fact uses, a module that wires it in. Only a file with
no behaviour goes into a ceremony. A file whose path has a space, a tab or a `#` cannot be written as an
anchor, so it is exempt from this rule.

A reader of the facts alone should know what the product now does differently and why; a reader who opens
an anchor should land on the lines that make it true. Mark `partial` honestly instead of anchoring a test
that does not reach the behaviour.
