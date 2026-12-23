# Handoff

State: code and tests written; full suite, review, map and PR still to do.

Decisions:
- `code serve-web` sets `VSCODE_CLI=1`, so the editor server never resolves the shell environment itself: it gets the same PATH.
- `lantern-git.ts`, `lsp/snapshot-root.ts` and the git calls in `skills.ts` run system git, which the bare PATH has; left as they are.
- `lsp-client.ts` uses the bundled node by absolute path; the workers in `setup-progress.ts` and `lantern-run-gate.ts` run in-process.
- The node check applies on Windows too; only the shell lookup is skipped there.
- `codex` installed only under nvm is still not discovered: binary discovery is unchanged.

Checked by hand: resolver bundled and run with `env -i` and the bare PATH; found nvm's `node` in about 2 s; a timed out real zsh left no process behind.

Not checked: the packaged app opened from Finder or the Dock; Windows and Linux outside CI.
