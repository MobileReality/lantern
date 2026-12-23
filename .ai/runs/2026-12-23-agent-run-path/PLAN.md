# Agent runs see the PATH of the user's shell

Goal: a run started by Lantern finds `node` when the app was opened from Finder or the Dock and only the interactive shell puts Node on PATH.

Plan unreviewed (unattended run).

1. `src/main/shell-path.ts`: ask `$SHELL -ilc` for PATH between markers; cache a success, retry a failure after a short TTL; nothing on Windows.
2. Merge it into the env of Claude and Codex runs, one-shot runs, the `claude` CLI fallback of the scanner and the embedded editor server.
3. A map run checks for `node` on that PATH before it starts and says what to do when it is missing or the shell failed.
4. Tests with an injected runner; one real resolver check from a clean environment.
