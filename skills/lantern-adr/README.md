# lantern-adr

- Created: 2026-12-15, in the Lantern repo (`skills/lantern-adr/`, the source of truth)
- Based on: the `lantern-adr 1` format and three-part test (`../lantern-setup/references/adr-format.md`),
  the `decisions.mjs` query (`../lantern-setup/scripts/decisions.mjs`), and the standalone
  `domain-modeling` skill's `adr-format` and `primitives` skill's section 4 (not/doing, why, revisit
  when). No scripts of its own: it runs `lantern-setup`'s `validate.mjs`, `decisions.mjs` and
  `lang.mjs`, so that skill must sit beside it.

Tells an agent how to record, supersede and deprecate ADRs in `.lantern/adr/` with no per-ADR human
approval (the user reads them read-only in Lantern), when a delegate may write one, how to read
what was decided before changing something, and how to import an existing `docs/adr/` once.

**Writes** `.lantern/adr/*.adr` and `.lantern/lang/<primary>/adr/*.json`, nothing else (plus the
one-time deletion of `docs/adr/` and a repointed instruction-file line on import). The delegate edit
permission for `.lantern/adr/*.adr` is in `../lantern-delegate/scripts/permissions.mjs`.

Tested by `test/lantern-adr-skill.test.ts`, which writes the files the import procedure prescribes
and runs `validate.mjs --settled` on them.

Not registered in the bundle yet (`scripts/lantern-bundle.mjs`) and not wired into the delegate,
reviewer or plan skills.
