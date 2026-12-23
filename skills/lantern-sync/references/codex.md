# Codex sync workflow

Read `authority.md` before acting. Resolve `lantern-setup` beside this skill first. If it is absent, run sync commands with `--provider codex`; the script then checks project `.agents/skills/lantern-setup`, `~/.agents/skills/lantern-setup`, and `${CODEX_HOME:-~/.codex}/skills/lantern-setup`. Stop if none contains both `SKILL.md` and `scripts/lib.mjs`.

Pass `--provider codex` to every sync command when the script location does not make the provider unambiguous. Follow the setup skill's `references/codex.md` model gate and dispatch brief.

For uncommitted source edits, run `status --provider codex`, then use the setup skill's `plan.mjs` pending/chunk refresh procedure and `validate.mjs . --settled`. Remove stale records and keys through that refresh procedure. Do not run `finish` or `verify`: `finish` examines `<base>...HEAD`, and `verify` deliberately rejects dirty source.

After the source commit has explicit approval and exists, `finish --provider codex` and `verify --provider codex` cover the committed branch change. `pr <id>` is reserved for an authorized, already-created pull request. Commit, push, pull-request creation, PR-record creation, and worktree cleanup remain separate stages subject to `authority.md`.

## Primitives and decisions

When the map has a `primitives` section or ADRs, give the `pr` call what the change did with them, for a pull request record and for the local record alike: `--primitive used:<id>` for each listed primitive it composed, `--primitive added:<id>` for each new one it wrote, `--primitive expanded:<id>` for one it extended, and `--adr added:<slug>` or `--adr superseded:<slug>` for each ADR it wrote or replaced (`superseded:` takes the old slug). Name only what the change really did; `verify` fails on an id or slug the map does not have, and on an `added` one that already existed on the base. A re-run keeps the lines unless the flag is given again, and then only what it names, so give all of them again. Entries are written as `lantern-primitives` and `lantern-adr` say, and `validate.mjs . --settled` must pass with them.

## A branch with no pull request

Once the approved source commit exists, write the local record: `pr --base <base> --provider codex` without an id, `--url` or `--title`, then `facts --base <base> --facts-file <json> --provider codex`. Read the record rules file `status` prints (`record-rules:`) and follow it for what `pr` and `facts` are given; under a mode without facts, skip `facts`. Both write to `.lantern/local/`, which is never committed, and `lantern --compare <base>..<branch>` shows the result. This grants no commit, push or pull request.

In a linked worktree both commands copy the files into the main checkout, and the copy fails without failing the command when the sandbox does not allow writing outside the worktree. They then print that the record is not in the project yet: run `carry --from <worktree> --branch <branch>` from the main checkout.
