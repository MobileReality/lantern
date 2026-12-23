---
name: lantern-adr
description: Record, supersede and deprecate architecture decision records in a project's `.lantern/adr/`, and import an existing `docs/adr/` folder into it. Use when a change makes a decision that is hard to reverse, surprising without context and a real trade-off ("record this decision", "write an ADR", "we decided not to do X", "supersede that ADR", "deprecate the ADR", "move our docs/adr into Lantern", "import the ADRs"); and before changing something an ADR may cover, to read what was decided (`decisions.mjs`). Agents write and maintain ADRs themselves, with no approval step per ADR: the user reads them in Lantern, and the reviewer checks them in the PR. Not for conventions (the instruction file), capabilities (the primitives section) or the map itself (`lantern-setup`, `lantern-sync`).
---

# Lantern ADR

An ADR here is a file, not a document: `.lantern/adr/<slug>.adr`, line-based, with its prose in
`.lantern/lang/<primary>/adr/<slug>.json`. It records a decision that steers: what we do, what we
refused, why, and when to look again. The grammar, the three-part test and the texts are in
`../lantern-setup/references/adr-format.md`; read it from disk, in full, before you write one. This
skill does not restate it.

`$L` is `lantern-setup`'s folder. Run every script from the project root. Needs a `.lantern/map`: with
none, say so and stop (`lantern-setup` builds it).

## Agents keep the record

There is no approval step per ADR. You write the file, `validate.mjs` checks it, and the PR carries it.
The user reads ADRs in Lantern, read-only; to change one they copy it into a chat and revise it with an
agent, which edits the file as below. Do not ask "may I record this?"; apply the test and either record
it or say in the PR why you did not.

## Read before you change

Before changing something an ADR may cover, ask what was decided:

```bash
node $L/scripts/decisions.mjs --file <path>
node $L/scripts/decisions.mjs --feature <id>
```

Either flag may repeat. It prints the live ADRs (accepted, proposed) cited by that file or linked to
that feature, with the primitives and not-primitives entries that apply. Honour a `not-doing`: do not
propose the refused alternative again. If the change must go against an ADR, supersede it (below)
instead of working around it.

## When to write one

Only when all three of the format's tests hold: hard to reverse, surprising without context, a real
trade-off. Fail one and it is not an ADR: a convention goes in the instruction file, a capability in
the primitives section. Most changes make no ADR; writing none is the normal result.

**A delegate may write one** when the change it makes carries such a decision (the task made it, it
passes the test). It does not record decisions it only found, nor ones the brief did not make: report
those instead. It writes the ADR in the same PR as the change, and cites the changed files.

## Record

1. Pick the slug: lowercase kebab-case, the decision as a short phrase, no number. It is the file name
   and line 2. `ls .lantern/adr` first: an existing ADR on the same decision is superseded, not
   duplicated.
2. Write `.lantern/adr/<slug>.adr` with your file editing tool (Write in Claude Code, `apply_patch` in Codex): header, `#opened` today, `#status accepted`
   (`proposed` only when the decision is not yet taken), then one `feature <id>` per feature in
   `.lantern/features` the decision concerns and one `file <path>` per mapped file it shapes, with
   `#<symbol>` where one function carries it. Cite only what exists in the map.
3. Write `.lantern/lang/<primary>/adr/<slug>.json` with `title`, `doing`, `why`, and `not-doing` and
   `revisit` when there is a refusal or a condition. `node $L/scripts/lang.mjs .` prints the primary
   language code. One plain sentence or two per key.
4. `node $L/scripts/validate.mjs . --settled` must exit 0. Fix; never skip.

Scratch goes to `.ai/tmp/`. Write only `.lantern/adr/` and `.lantern/lang/`, and only these files.

## Supersede and deprecate

- **Supersede**: the decision changed. Record the new decision as a new ADR (a new slug, the steps
  above), then edit the old one's `#status` line to `#status superseded <new-slug>`. Never rewrite the
  old ADR's texts or delete it: it is the history of why the project changed course. Link the new one
  to the same features and files.
- **Deprecate**: the decision no longer applies and nothing replaces it (the feature is gone, the
  constraint lifted). Change `#status` to `deprecated`. Same rule: keep the file and its texts.
- A `proposed` ADR that is taken becomes `accepted` by editing the one status line.

Run `validate.mjs . --settled` after each. The reviewer checks that a superseded ADR names an existing
successor and that the old texts were left alone.

## Import an existing `docs/adr/`

A one-time migration. Do it in one PR.

1. List the folder `legacy-decisions.mjs` printed (`docs/adr/` or `docs/decisions/`, here `<folder>`) with
   `git ls-files <folder>`. Read each file in full.
2. Apply the three-part test to each. One that fails is **dropped**: write no ADR for it, and name it
   and the reason in the PR body. Do not keep a decision log nobody needed.
3. For each that passes, `docs/adr/NNNN-slug.md` (or the same name in `<folder>`) becomes `.lantern/adr/<slug>.adr`: the number dropped,
   the slug kept (kebab-case; shorten it if it was long). `#opened` is the ADR's own date when the file
   carries one, else the date it was added: `git log --diff-filter=A --format=%cs -- <file>` (the last
   line is the first commit). `#status`: `accepted`, `deprecated` or `superseded <slug>` as the old
   file's status says; `proposed` stays `proposed`. A `rejected` one has no status here: it becomes
   the `not-doing` text of the ADR that won, or is dropped and listed in the PR. An old ADR that
   supersedes another sets that one's status, and both must be imported (or the superseded one
   dropped, then the successor is simply `accepted`). When an old ADR passes the test but the ADR that
   superseded it does not, import the old one as `deprecated`, so no `superseded <slug>` names a
   missing ADR.
4. Link each to what it is about: `feature <id>` for the features in `.lantern/features` it
   concerns, and `file <path>` for the mapped files it names or shapes. A file's feature is the
   `#feature` line of its record in `.lantern/map/`; the ids and their texts are `.lantern/features` and
   `.lantern/lang/<primary>/features.json`. Cite only files that are mapped.
5. Put the old prose into the texts, trimmed to the keys: the decision becomes `doing`, the
   reasons `why`, the alternative refused `not-doing`, a condition to reconsider `revisit`, a short
   noun phrase `title`. Keep the author's meaning; do not invent a reason the file does not give.
6. `node $L/scripts/validate.mjs . --settled` must exit 0.
7. Compare, then delete: compare each old file with what you wrote and carry every warning, command and
   detail it held into a text or the PR; delete the folder only when nothing is lost: `git rm -r <folder>`.
   If the instruction file that routes to `<folder>` (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md` or `.github/copilot-instructions.md`) has such a line, repoint it to `.lantern/adr/` and `node $L/scripts/decisions.mjs --file <path>`.
   An attended agent edits the line and shows it in the PR body. An unattended delegate does not edit
   an instruction file: it reports the exact old and new line in its Report.

Anything the old ADRs held that is not a decision (a convention, a how-to) is not moved here; say in
the PR where it went or that it was dropped.

## No importance on an ADR

An ADR carries no importance word and no group: the three-part test already keeps out everything minor, so
every ADR that exists matters. Readers order them by status (accepted and proposed first), then by `#opened`
date. Importance and groups belong to primitives (`lantern-primitives`).

## Rules

- **Three-part test or no ADR.** A refusal that fails it goes in the PR or the instruction file.
- **No numbers.** The date and the status carry the order.
- **Never delete or rewrite a recorded ADR's texts.** Change its status and add a new ADR.
- **Names come from the map.** `feature` and `file` lines must exist; `validate.mjs` fails otherwise.
- **Writes only `.lantern/adr/` and `.lantern/lang/`.** Never the primitives map, never the instruction
  file except, attended, to repoint an imported `docs/adr/` route. A change to the map's own records goes through
  `lantern-sync`.
