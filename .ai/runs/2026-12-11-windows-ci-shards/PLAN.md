# Plan

Shard the Windows unit tests over four jobs with a weight-balanced sequencer, keep an aggregate job named `test (windows-2022)`, tune Defender and temp on Windows, cut git spawns in `test/helpers/git-repo.ts` and `host-world.ts`.
