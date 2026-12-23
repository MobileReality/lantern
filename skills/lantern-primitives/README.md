# lantern-primitives

- Created: 2026-12-15, in the Lantern repo (`skills/lantern-primitives/`, the source of truth)
- Based on: the `primitives` section type of `lantern-setup`'s `references/format.md` ("Sections"), the
  `decisions.mjs` lookup in `lantern-setup/scripts/`, and the standalone `primitives` skill's thinking: jobs
  first, never a catalogue, evidence before creation, three failure modes (it could not find it, it invented
  its own, you cannot tell what it used), prune by usage, record refusals.
- Reference: none; a project's `docs/primitives.md` is what the import reads.

Keeps a project's primitives as one section of the Lantern map, `.lantern/sections/<id>.section` of type
`primitives`: `prim` (when to use it, what it replaces) and `notprim` (why a named module is not one), each
citing a mapped file, with the texts in `lang/<primary>/sections/<id>.json`. Agents find with
`decisions.mjs --file <path> | --feature <id>`, add, expand and prune entries themselves with no approval
step per entry, and a person reads them in Lantern. Each `prim` may carry an importance word (`core`, `niche`)
and a group (`in:<group>`, groups declared with `group <id>`, needed from 6 entries on), judged by the skill's own test so a reader sees
which primitives matter and which job each belongs to. The skill also imports an existing `docs/primitives.md`
once, then deletes it and points the instruction file that routes to it (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md` or
`.github/copilot-instructions.md`) at the section.

**Writes** `.lantern/sections/` and `.lantern/lang/<code>/sections/` with the agent's file editing tool, and for an
import also deletes the old primitives file and changes its routing line in the instruction file. Nothing else. It
never commits or pushes, writes no decision (that is `lantern-adr`) and maps no file (that is
`lantern-setup`).

Needs `lantern-setup` beside it (`../lantern-setup`, in this repo's `skills/` or a project's
`.claude/skills/` or `.agents/skills/`) for the format, the model policy, `validate.mjs` and `decisions.mjs`.

`test/lantern-primitives-import.test.ts` writes the section the import procedure prescribes (the two
fenced blocks of `SKILL.md`) into a fixture project with a mapped file and a small `docs/primitives.md`, and
checks that `validate.mjs . --settled` exits 0 and that `decisions.mjs --file` finds the entry; the same
section without its `prim` text fails.

Part of the Lantern bundle (`scripts/lantern-bundle.mjs`) for Claude and for Codex.
