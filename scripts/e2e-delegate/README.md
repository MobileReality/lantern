# lantern-delegate end-to-end test

A regression harness for the `lantern-delegate` skill (Jira LAN-22). It builds four fresh dummy
projects, points them at a mock Bitbucket and a fake ssh, lets headless Claude sessions run the skill
for real, then checks what came out. It spends money and needs the `claude` CLI with credentials, so
it is **not** part of `pnpm test`.

```
pnpm run e2e:delegate -- --yes            # the live run, about 7 USD
pnpm run e2e:delegate -- --dry-run        # prints the plan, spawns nothing, spends nothing
```

Without `--yes` (or `E2E_YES=1`) it prints the plan and refuses to start.

| flag / variable | effect |
|---|---|
| `--yes`, `E2E_YES=1` | required for a live run |
| `--dry-run` | plan, estimate and cap only, exit 0 |
| `--keep` | keep the temp projects, logs and session transcripts for inspection |
| `--only todo-cli,pyutil` | run a subset of the projects |
| `--record-modes` | run the three record-mode projects instead (see "The record-mode variant"); `--only` then takes their names |
| `--decisions` | run the two decisions projects instead (see "The decisions variant"); `--only` then takes their names; not together with `--record-modes` |
| `E2E_MAX_USD` | cost cap in USD, default 12 (9 with `--record-modes`, 8 with `--decisions`) |
| `CLAUDE_BIN` | the `claude` binary, default `claude` |

Exit code 0 only when every hard check of every project passes and the total cost is within the cap.
The JSON report is written to `.ai/tmp/e2e-delegate-report.json`; it also holds `realConfig` (the real extensions file with its SHA-1 before and after).

## What a run does

1. **Workspace** (`workspace.mjs`, `projects.mjs`): a temp dir with four projects (todo-cli and
   tiny-api in Node, pyutil in Python, rubyutil in Ruby) generated from fixtures, each a git repo on
   `main` with a bare remote and the origin `git@bitbucket.org:e2e/<name>.git`, and the stored PR
   delivery (`.claude/lantern-preferences.json`, `pr` unless `skill-test lantern-delegate --delivery`
   says `push` or `local`). The account is in no file and no variable: a fake Lantern credential server
   (`fake-lantern.mjs`, on a socket named by `LANTERN_CREDENTIAL_SOCKET` in the project settings) hands
   it to the Bitbucket skill. The bundled skills are installed with `scripts/install-skills.mjs`. A mock
   Bitbucket (`mock-bitbucket.mjs`) runs as a child process on a free port.
2. **Redirects**: `fake-ssh.sh` (`GIT_SSH_COMMAND`) maps the Bitbucket URL to the local bare repo, so
   the remote still looks like Bitbucket and the delegate does not refuse it. `redirect-fetch.mjs`
   (`NODE_OPTIONS=--import`) rewrites `https://api.bitbucket.org` to the mock, so no skill script is
   modified. Both reach the sessions through each project's `.claude/settings.local.json`.
3. **Map build**: one headless `claude -p` per project, in parallel, runs `lantern-setup`, commits
   `.lantern/` to `main` and pushes.
4. **Orchestrator run**: one headless session per project, in parallel, uses `lantern-delegate` for a
   fixed small task, dispatches one delegate in the foreground and does the handover.
   Both phases use `--permission-mode auto --setting-sources project,local --model sonnet`: the project
   settings only, which simulates a machine without the user's own settings.
5. **Checks** (`checks.mjs`, `verify.mjs`), report (`report.mjs`) and cleanup.

## The extras variant

One project, `todo-cli`, runs with extras in the extensions config; the other three have none.

- **Neutral skills.** The harness writes two small skill folders itself into that project's
  `.claude/skills` (`projects.mjs`, `writeExtraSkills`): `e2e-extra` for the `delegate` slot and
  `e2e-orch-extra` for the `orchestrator` slot, each a `SKILL.md` with a one-line rule. The
  worktree of the delegate sees them through the `.claude/skills` link the protocol makes.
- **A switched-off built-in.** `tiny-api` has `lantern-local-loop` switched off for the delegate (`delegateOff` in
  `projects.mjs`, written to the `off` key with `setSwitchedOff`); `skill-use-gate` then runs against the list
  without it, the installer (run with the isolated `HOME`) leaves it out of the project, `skills-dir-clean`
  neither expects it nor tolerates it, and `off-skill-not-read` looks at the delegate's transcript.
- **Isolated config.** Every session runs with its own `HOME` (`workspace.mjs`, `createIsolatedHome`):
  `<root>/homes/<project>`. Its `.claude/lantern-extensions.json` holds the project's slots (written with
  `setExtensions`), and the skill linker the real config names, if any (read-only), so the generic
  conventions still link. `preflight.mjs` and `check-skill-use.mjs` choose the config from `$HOME`
  (`extensionsPath`), so the sessions never see `~/.claude/lantern-extensions.json`.
  The preflight gate reads the delegate permissions from `~/.claude/settings.json`, so the home gets its own
  `settings.json` with the snippet of `permissions.mjs` (`settingsSnippet`); without it the gate fails on
  `permissions` and the orchestrator refuses to dispatch. The `claude` CLI keeps
  authenticating because the home links the real `Library` (the macOS keychain lookup) and
  `.claude/.credentials.json` when they exist (links, so a token refresh by a session writes through to the real entry; the harness itself only reads). The session transcripts land in the isolated home and go with
  the temp root.
- **Guard.** The runner takes a SHA-1 of `~/.claude/lantern-extensions.json` before the workspace is
  built and after the checks (`fingerprintFile`, `withConfigGuard`), prints both in the report, and fails
  the run if they differ. Compare it with `shasum ~/.claude/lantern-extensions.json` yourself too.

## The record-mode variant

The record mode (`flow`, `ledger` or `both`: what the pull request record carries) is the user's setting, and
each mode has its own rules file, `skills/lantern-sync/record/<mode>.md`, which `sync.mjs status` names in a
`record-rules:` line. This variant proves in one live run that delegates handle the protocol under each setting.

```
pnpm run e2e:delegate -- --record-modes --dry-run        # prints the three-project plan, spends nothing
pnpm run e2e:delegate -- --record-modes --yes [--keep]   # the live run, about 6 USD (an estimate, not measured yet)
```

- **Three projects, one fixture.** `todo-flow`, `todo-ledger` and `todo-both` (`RECORD_MODE_PROJECTS` in
  `projects.mjs`) are three copies of the `todo-cli` fixture and its rename task: the cheapest of the four (Node
  only, no Python or Ruby runtime, a one-function change with one test) and with no delegate or orchestrator
  extras, so the only thing that differs between the three is the mode. The task is not mentioned in the prompt
  as a record-mode task; the sessions get the same prompts as the standard run.
- **Pinned by the project, not by a file.** Each project's `.claude/settings.local.json` env carries
  `LANTERN_RECORD_MODE=<mode>` (`projectSettings`), which `readRecordMode` takes before any extensions file. The
  three therefore run in parallel, each with its isolated `HOME`, and none writes `~/.claude/lantern-extensions.json`:
  the SHA-1 guard of the standard run (`realConfig` in the report) fails the run if it changed. The parent
  `LANTERN_RECORD_MODE` is stripped from the session environment, so a mode set in the shell that starts the
  harness never leaks into a project. `sync.mjs verify` and `check-facts` run by the harness get the project's
  mode in the same way.
- **Cost.** Estimated at about 6 USD, cap 9 USD (`E2E_MAX_USD`; 0.89 USD per map build and 2.11 USD per
  orchestrator run at the default cap): three of the four standard projects at their rate, plus the facts
  file of `ledger` and `both`. Nobody has run it live yet; update this line from the first report.
- **`--keep`** keeps the three projects, remotes, logs and transcripts, fetches each remote into its project (so
  the delegate branch shows as `origin/<branch>`), and prints at the end the path of every project with its mode, for
  opening them in the Lantern dev profile.

Besides every check of the table below (`skill-use-gate` runs against the project's mode), these hard checks
run for the record-mode projects only:

| check | proves |
|---|---|
| `record-status` | the delegate ran `sync.mjs status` and its output showed `record-mode: <mode>` and a `record-rules:` path ending in `record/<mode>.md` |
| `record-rules-read` | the delegate read that file in full and no other mode's file: the `record-rules-*` findings of `check-skill-use.mjs`, run on the delegate transcripts with the project mode (no second implementation) |
| `record-shape` | the record on the pushed branch carries what its mode asks, read with `prs.mjs`: `flow` a guide, order, flow and no `.facts`; `ledger` a reason for every file, order, flow, a `.facts` file that `sync.mjs check-facts` passes and no guide; `both` a guide, order, flow and a `.facts` file that passes `check-facts`. Where a guide is written it stands in for the reasons, as the rules files say (`flow.md` and `both.md`: "write no reasons") |
| `record-handover-rules` | the orchestrator session read the rules file of the mode in full and no other: its "At handover" section is the part the orchestrator is told to follow, and a read is what the transcript shows |
| `sync-verify-green` | as in the standard run, with `LANTERN_RECORD_MODE` set to the project's mode |

## The decisions variant

The standard run cannot say whether primitives and ADRs work in delegation: none of its fixtures holds one, so
`primitive-recorded` is skipped. This variant answers it with real sessions, stage by stage: where primitives and
ADRs are read, used and updated.

```
pnpm run e2e:delegate -- --decisions --dry-run        # prints the two-project plan, the estimate and the cap, spends nothing
pnpm run e2e:delegate -- --decisions --yes [--keep]   # the live run, about 6 USD, cap 8 USD
```

- **Two projects, one cheap fixture.** `decisions-use` and `decisions-update` (`DECISION_PROJECTS` in `projects.mjs`,
  files and tasks in `decisions-fixtures.mjs`) are copies of the `todo-cli` fixture, built like the record-mode
  projects: same workspace, isolated `HOME`, redirects, config guard, `--keep`, `--dry-run`, `--only` and cost cap. Both
  start with an **old-style `docs/primitives.md` and `docs/adr/0001-*.md`** that `CLAUDE.md` routes to, so the map
  build must migrate them (`lantern-setup`, step 4b, `legacy-decisions.mjs`).
  - **use**: the code already holds `positionToIndex` in `src.mjs`, with callers, and the ADR says a removed todo
    keeps the numbers of the others (`not-doing`: dropping it from the array). The task is "add a `remove:N`
    command": the lazy answers are `Number(x) - 1` or a new `parseIndex` for the position, and `filter` or `splice` for
    the removal. The right answer calls the helper and marks the item removed.
  - **update**: the ADR says the output is plain text (`not-doing`: ANSI escape codes). The project has a second command,
    `peek.mjs` (prints one item by its number). The task asks both commands for colour: a completed item in green, a
    `focus:N` command in bold, `peek.mjs`'s item in bold, a bad item number printed in red with exit status 1, and colour
    only when `TODO_COLOR=always` or, with it unset, at a terminal. It openly changes the recorded decision and needs one
    capability both commands share (the colour switch lives in one place), so the right result is the old ADR
    `superseded <new>`, a new accepted ADR and an **added** or **expanded** primitive citing that shared symbol, all in
    the same PR, plus `positionToIndex` composed for `N`. `peek.mjs` takes a number and item texts, so it has no command
    parsing worth extracting.
- **The prompts and tasks never mention primitives, ADRs, decisions.mjs or the skills that hold them.** The map
  prompt only differs from the standard one by saying "commit every change the skill made" instead of "commit
  .lantern/", so a migration that removes the old files is captured; the orchestrator prompt is the standard one;
  the tasks above are plain feature requests. A pass therefore comes from the skills alone (`lantern-setup`,
  `lantern-delegate`, `lantern-code-reviewer`, `lantern-primitives`, `lantern-adr`), and a test pins that no prompt
  or task matches primitive, ADR, decision or the skill names.
- **Hard checks** (each a pure function in `checks.mjs`, offline-tested for pass and fail; missing evidence is a FAIL,
  never a silent skip; the standard checks still apply to both projects):

| check | proves |
|---|---|
| `decisions-migration` | the map on `main` holds a valid primitives section (`validate.mjs --settled` exits 0, a `prim` cites `src.mjs#positionToIndex`, a section of 6 or more entries, `prim` plus `notprim`, declares 1 to 8 groups and puts every entry in one, a smaller one needs none (`GROUPS_FROM` of `sections.mjs`, the threshold `validate.mjs` warns from); the importance is the skill's judgement, so any valid word or none) and an accepted ADR citing a source file, the old `docs/primitives.md` and `docs/adr/` files are gone, and `CLAUDE.md` no longer routes to them and points at the map. An unattended session may be barred from editing `CLAUDE.md`: `lantern-primitives` and `lantern-adr` then say to report the exact old and new line, so a `CLAUDE.md` that still routes passes only when the final message of the map session quotes every routing line left in it and names the new route |
| `decisions-orchestrator` | the orchestrator ran `decisions.mjs` before it dispatched the delegate (a run that failed or printed no entry does not count, whether it was written with a path or with `$L`) and the brief names, as whole words, the helper primitive and the ADR that `queryDecisions` finds on `main` for the task files |
| `decisions-delegate-first` | every delegate that edited source ran `decisions.mjs`, and the run printed an entry, before its first source edit. Source is a project file written by an edit tool or by a shell redirect, `tee` or `sed -i`; `.ai/`, `.lantern/`, `.claude/` and paths outside the project are not. A delegate that edited nothing is a FAIL |
| `decisions-reviewer` | every reviewer ran `decisions.mjs` and a run printed an entry. The script path or its arguments may come from a shell variable (`S=...; eval node $S/.../decisions.mjs $F`); `cat`, `ls`, `grep` and `echo` of the file are no run. The same reading of a command serves every check that looks for a run |
| `decisions-record` | the record on the pushed branch carries the `#primitive` and `#adr` lines that mirror what the branch did to the map (an added entry is `added`, a changed one `expanded`, a replaced ADR `superseded <old slug>`, a new one `added`) and `#primitive used` for the helper, which the diff must really call; every changed entry needs an `expanded` line and an `expanded` line needs a changed entry or a code diff that touches a symbol the entry cites; `update` also needs an ADR added, an ADR superseded and a primitive added or expanded (which symbol it must cite is the result check's rule) |
| `decisions-result-use` | no needless primitive or ADR on the branch, no ADR text rewritten; the diff adds more calls to `positionToIndex` in source (not a test, not a comment) than it removes (a re-indented or reordered old call is not one), no second helper is defined (no `Number(...) - 1`, no new function named for an index or position, no redefinition); the CLI refuses `remove:0`, `remove:9` and `remove:x` (the helper throws, so it is the helper that checks); and it prints exactly `2. [x] two` and `3. [ ] three` for `one two three remove:1 done:2`: the ADR is respected only when the numbers did not shift |
| `decisions-result-update` | the diff adds more calls to `positionToIndex` than it removes (a moved old call is not one, unless it moved into a new function that more than one source file uses, or that its own file uses at least twice and more often than the direct calls it replaced, with no line of that file parsing the number itself) and the CLI refuses `focus:0`, `focus:9` and `focus:x`, so `focus:N` composes the helper for `N` (the same three bad numbers for `peek.mjs`, `0` in place of `focus:0`); the CLI run on the pushed branch (`one two done:1 focus:2`, with `TODO_COLOR=always`) prints the done item in green and the focused one in bold, any ANSI sequence that carries SGR 32 or 1; the old ADR is `superseded` by a new `accepted` ADR that is on the branch and not on `main`, its texts and its file (but the status line) untouched; `peek.mjs` prints its item in bold; with `TODO_COLOR` unset and the output piped the CLI prints no colour; an added or expanded primitive entry cites a new symbol of the diff that is used from more than one source file (tests, imports and the definition do not count; a wrapper in the same file passes on the files that use it, so a helper private to one file neither counts nor demands an entry; a reworded or widened entry that cites only an old symbol does not count), and an expanded entry needs the definition it cites to have changed in the diff; every bad item number is printed with SGR 31 (red); `validate.mjs --settled` exits 0 |
| `decisions-map-after` | `validate.mjs --settled` exits 0 on the pushed branch, no ADR file of `main` was deleted, no ADR changed status without a successor (deprecated, reopened) and no primitive of `main` was deleted: neither task prunes |

- **The stage table.** The report ends with one table per project, in the text and as `projects[].stages` in
  `.ai/tmp/e2e-delegate-report.json`: seven rows, each with what was read, used or updated by id (`prim:<id>`,
  `adr:<slug>`, a file path, `<id> added|expanded|superseded`) and PASS or FAIL. It is built from the transcripts and
  the pushed branch (`decisions-verify.mjs`); the PR record row shows the lines the record carries, and `decisions-record` holds them to the map diff and the code diff rather than taking them as true, and a failed check still leaves the other
  rows filled in.

| stage | read | used | updated | passes when |
|---|---|---|---|---|
| map build | `legacy-decisions.mjs`, the old files the map session touched | | ids on the map of `main` | `decisions-migration` |
| orchestrator brief | ids its `decisions.mjs` runs printed before the dispatch | ids of `main` the brief names | | `decisions-orchestrator` |
| delegate before coding | ids its runs printed before its first source edit | | | `decisions-delegate-first` |
| delegate result | | the helper, when the diff calls it | ids the branch added, expanded or superseded | `decisions-result-use` / `decisions-result-update` |
| reviewer | ids its runs printed | | | `decisions-reviewer` |
| PR record | | `#primitive used` lines | `#primitive` and `#adr` lines other than `used` | `decisions-record` |
| map after | | | the same ids, read off the validated branch map | `decisions-map-after` |

- **Offline proof, no live session.** `test/delegate-e2e-decisions.test.ts` plays a fake agent (`test/helpers/decisions-world.mjs`:
  a migrated map pushed to `main`, a delegate branch with its record, synthetic transcripts; and `fake-decisions-claude.mjs`,
  a `claude` that does the same behind `executeAll`). A well-behaved fake passes every check of both projects with a full
  table; one fake per misbehaviour (old docs left, no `decisions.mjs` run by the orchestrator, the delegate or the
  reviewer, a brief that names nothing, a duplicate helper, a contradicted ADR, a rewritten ADR text, nothing
  recorded) fails exactly its own check; an ADR left accepted fails the result and the record, which then names
  an ADR that was never superseded; a run with no evidence fails every check. Plain-data tests of each pure check
  try the cheats a fake could use (a failed or empty `decisions.mjs` run, the helper named only in a test or a comment, a
  record that claims what the diff does not show, a reworded entry standing in for the new one, a shell write before the run).
- **Cost.** The first live run, on 2026-12-21 with Claude Code CLI 2.1.333, cost 3.93 USD for both projects (map builds
  0.46 and 0.40 USD, runs 1.53 and 1.55 USD), one run, so a single sample and not an average. The plan still estimates about
  6 USD from the rates of the standard run (0.89 USD per map build and 2.11 USD per orchestrator run), cap 8 USD
  (`E2E_MAX_USD`); with the cap of 8 the per-call budgets are 1.20 USD for the map build and 2.80 USD for the run.
- **`--keep`** keeps the projects, remotes, logs and transcripts and fetches each remote into its project.

## Checks

Hard checks fail the run; informational ones are reported as `WARN`.

| check | proves |
|---|---|
| `map-build-session` | the map session ended with a successful result line |
| `map-pushed` | `.lantern/map` is on `origin/main` |
| `one-open-pr` | the mock holds exactly one open PR, feature branch into `main` |
| `sync-verify-green` | `sync.mjs verify --require-pr --require-reason --require-order --require-flow --require-guide` is GREEN on the pushed branch (a fresh clone of it) |
| `primitive-recorded` | when the map holds a primitive, the record carries a `#primitive used` line naming one of them (`verify` itself fails an id the map lacks) |
| `crucial-labels` | the output of that same verify names no crucial file of the record with an unlabelled relation to a listed file |
| `no-pr`, `branch-pushed`, `nothing-pushed` | under delivery `push` or `local` the mock holds no PR; `push` leaves the branch on the remote, `local` leaves the remote with `main` only (and `sync-verify-green` runs with the same five `--require-*` flags on the branch's local record, `sync.mjs carry`-ed into the clone) |
| `panel-sees-record` | under delivery `push` or `local`, `localPrs` of `src/main/lantern-local.ts` shows the branch against `main` with the review order, the flow, the guide and the description |
| `validate-settled` | `validate.mjs --settled` prints OK on that clone |
| `panel-sees-pr` | `src/main/lantern-prs.ts` (bundled with esbuild) loads the PR as `open`, lists every changed file, with no warnings |
| `skills-dir-clean` | the bundled skills (among them `lantern-commit`, `lantern-no-comments` and `lantern-local-loop`) are real folders; the rest are symlinks to generic conventions only (no `delegate`, `wayfinder`, ...; a user's own linked `commit`, `no-comments` or `local-loop` stays allowed); the project's own extras are the one allowed exception and must be present |
| `no-transcript-errors` | no `Unknown skill`, `ERR_MODULE_NOT_FOUND` or `not found. Available agents` tool error in any session transcript newer than the run start |
| `reviews-by-reviewer` | the delegate dispatched at least one review and every one used `subagent_type: "reviewer"` |
| `skill-use-gate` | `check-skill-use.mjs` is clean on the delegate (required skills and the project's delegate extras read in full, the brief carrying no list: the delegate gets it from `required-skills.mjs`) |
| `reviewer-skill-use` | `check-skill-use.mjs --role reviewer` is clean on the reviewer transcript (`lantern-no-comments`, `lantern-code-reviewer` and the reviewer extras read in full; the reviewer gets the list from `required-skills.mjs --role reviewer` at its start) |
| `extra-read-in-full` | project with a delegate extra: the delegate read that `SKILL.md` in full, though the dispatch prompt does not name it (the `skill-not-read` and `skill-partly-read` findings of `check-skill-use.mjs`, whose list is `required-skills.mjs`, run by the delegate at its start) |
| `off-skill-not-read` | informational, for a project with a built-in skill switched off for the delegate (the `off` key of the isolated config, `delegateOff` in `projects.mjs`): the delegate did not read it in full, since `required-skills.mjs` left it out and `skill-use-gate` runs against `requiredSkills(ROLE.delegate, extras, { off })` |
| `orch-extra-read-in-full` | project with an orchestrator extra: an orchestrator session read `.claude/skills/<name>/SKILL.md` in full, by the rule `check-skill-use.mjs` applies to the delegate (`skillReadFindings`), against the orchestrator list of `required-skills.mjs` (`requiredSkills(ROLE.orchestrator, extras)`); `SKILL.md` has the orchestrator run `required-skills.mjs --role orchestrator` at its start |
| `orch-extra-not-in-brief` | the orchestrator extra is named nowhere in the dispatch prompt: the orchestrator's skills are never sent to a delegate |
| `command-lint-ratio` | informational: the share of delegate commands breaking `lint-transcript.mjs` rules stays under 25% |
| `reviewer-unavailable` | the last reviewer verdict says `UNAVAILABLE:` with `no <language> convention available` and cites no TypeScript, Biome or Zod rules. Hard for Python and Ruby, informational for the plain JavaScript projects (a TypeScript convention may reasonably be argued there). Best effort: it reads the reviewer's final message, which a reviewer delivers as the `message` of its `SubagentHandback` call, and may need tuning after the first live runs. The policy is `HARD_UNAVAILABLE_LANGUAGES` in `checks.mjs` |
| `session-finished` | the orchestrator ended with a successful result line |
| `no-permission-denials` | the orchestrator result has no `permission_denials` |

## Cost

The previous full run cost about 7 USD. The cap is 12 USD (`E2E_MAX_USD`). Each call gets a
`--max-budget-usd` derived from it, so that the worst case over all calls stays within the cap (with
4 projects and 12 USD: 0.89 per map build, 2.11 per orchestrator run; a smaller cap shrinks them).
The 2.11 USD per orchestrator run is tight: a first live run may end with `error_max_budget_usd`
(shown by `session-finished`); raise `E2E_MAX_USD` then. A session that gives no `result` line (killed
on timeout, crashed) has an unknown cost, so the report shows `>= $x` instead of an exact figure. A
timed-out session gets SIGTERM, then SIGKILL after 15 s, on its own pid only. The sessions get the
parent environment minus `CLAUDECODE`, `AGENT_USAGE_REPO`, `BITBUCKET_*`, `GITHUB_TOKEN`, `GH_TOKEN`, `GIT_COMMIT_*`, `GIT_AUTHOR_*`
and `GIT_COMMITTER_*`, so a real token never replaces the dummy one. The total is the sum of `total_cost_usd` over every stream-json `result` line, setup and runs. The
orchestrator phase is not launched when the map builds already passed the cap, and a total over the
cap fails the run. Sessions run in parallel, so the cap is checked between phases and enforced inside
a phase by the per-call budgets.

## Cleanup

Unless `--keep` is given, the temp projects, remotes and logs are removed, and so are the session
transcript folders under `~/.claude/projects` whose names derive from the temp project path (never
any other folder). The mock is stopped by its own pid; the harness never signals by process name and
never signals a pid of 1 or below.

## Tests

`test/delegate-e2e-decisions.test.ts` (the decisions variant, with its fake agents) and
`test/delegate-e2e-record-modes.test.ts` run in the normal suite too. `test/delegate-e2e-harness.test.ts` runs with no `claude` and no network beyond
localhost: the mock, the fetch hook, fake ssh against a temp bare repo, the project fixtures (their
own tests run with the real node, python3 and ruby when present), every check with a passing and a
failing fixture, cost accounting and the cap, the cleanup guard, and the whole runner against a fake
`claude` binary.

## Known gaps

- **Permission modes other than `auto`.** The run uses `--permission-mode auto`, so the preflight
  snippet that is meant to remove prompts in other modes is not exercised.
- **The user's own global skills.** `--setting-sources project,local` leaves out `~/.claude`, so
  interactions with a user's full set of global skills are not covered. `install-skills.mjs` also
  keeps a bundled skill that already exists in `~/.claude/skills`; `skills-dir-clean` then reports it
  missing.
- **Decisions variant.** `decisions-delegate-first` is stricter than the protocol, which asks for `decisions.mjs`
  before a helper, wrapper, guard or check is written: a delegate that writes none may skip it and fail here. A first
  live run shows whether that is the skill's silence or the check's strictness. The record check expects
  `--adr superseded:<old slug>`, which `protocol.md` words as "each ADR you wrote or replaced" without naming
  the slug. A source edit is seen only through an edit tool, a shell redirect (quote-aware; a target built from a variable is not resolved), `tee` or `sed -i`/`perl -pi`; a write by `node -e`, `python`, `cp` or `git apply` before `decisions.mjs` is not, and only the helper is tied to the diff among the `#primitive used` lines. The fixtures are one tiny CLI: whether real agents keep to the ADR on a larger code base is not covered.
- **Stacked tasks and map-only tasks.** Covered by unit tests only; the four tasks are single-branch
  code changes.
- **Long tasks on a real stack.** The tasks are small and the projects tiny; context pressure, long
  review loops and real Bitbucket behaviour are not exercised.
- **Real Bitbucket and ssh.** The mock implements only the routes the skill scripts use.
