# Changelog

All notable changes to Lantern are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Release packages are on the
[releases page](https://github.com/MobileReality/lantern/releases).

## [Unreleased]

## [0.8.1] - 2026-12-28

### Added

- A local comparison of a branch (`lantern <folder> --compare base..head`) shows the Behaviour
  Ledger from the branch's local record, when that record and its facts are for the branch's latest
  commit.
- The primitives and ADRs a pull request adds or changes can be opened, read and copied from its
  review, whatever branch is checked out.
- A Keyboard shortcuts screen, opened from the command palette, the application menu or the
  Keyboard shortcuts row in Settings. It lists every command with its shortcut, with a search by
  command or key. Change records the next shortcut you press, Remove unbinds a command and Reset
  brings back its default. Taking a shortcut another command uses says which command lost it, and
  the shortcuts of the system menus (copy, paste, undo, quit, close and the like) are refused.
- Codex projects get `lantern-primitives` and `lantern-adr` too, and the Codex guides of
  `lantern-setup`, `lantern-delegate` and `lantern-sync` say when to use them.

### Changed

- Review screens name a local comparison by its two sides and call it a comparison. A few labels
  still say pull request.
- The Codex guides of `lantern-sync` and `lantern-delegate` say how to write the local record and
  Ledger facts for a branch with no pull request.
- Dependency updates: Electron 45.8.2, which brings security fixes in Chromium and Node.js, marked
  18.4.4 for the Markdown renderer, pixi.js 8.24 for the graph and shiki 4.8 for syntax
  highlighting.

### Fixed

- Agent runs, map runs included, and the built-in editor now see the PATH of your shell on macOS
  and Linux, so Node installed with nvm is found when Lantern is opened from Finder or the Dock.
  Writing the reasons for local changes uses it too, and so does the session list when it has to
  ask the `claude` command.
- A map run that still cannot find Node says so and does not start, instead of failing inside the
  agent.
- An unreadable or empty `--compare` value is now reported instead of silently ignored.
- A comparison that ends in `HEAD` now shows the local record of the branch that is checked out.
- In a project that is a subfolder of its repository, opening a pull request file no longer says
  that the file is not in that version.
- The bundled language server uses a release of `semver` without the known advisory.

## [0.8.0] - 2026-12-22

### Added

- Primitives and architecture decision records (ADRs) in the `.lantern/` map: primitives are the
  named capabilities a project wants agents to reuse instead of rewriting, and ADRs are short files
  that say what was decided and why.
- A read-only Decisions panel, shown when the map has any of them. Search it by name, text, group,
  file or feature, filter by kind (and by importance, when primitives are ranked), and copy an
  entry's path, id and text into an agent chat. Decisions come first, then core primitives, the
  other groups and the modules marked as not primitives.
- The Ledger and the left panel of a pull request list the primitives and decisions its record
  names, and whether each was used, added, expanded or superseded. Click one to open it in the
  Decisions panel.
- Two skills installed with Lantern: `lantern-primitives` finds, adds and prunes primitives, and
  `lantern-adr` records and replaces decisions.
- `lantern-setup` imports an existing `docs/primitives.md` and `docs/adr/` (or `docs/decisions/`)
  into the map. Only an agent that may edit files removes the old ones; Set up and Refresh in the
  app only report them.

### Changed

- `lantern-setup` checks decision files, and planning lists the primitives and decisions that cover
  the files a change starts from.
- Delegates look up primitives and decisions before their first edit, and register a new function
  or module that two or more source files use as a primitive, or say why not. They record what they
  used and changed on the pull request, and may now write decision files without asking.
- The reviewer now blocks a change that goes against an accepted decision, duplicates a primitive,
  uses a module marked as not a primitive, or goes around a core primitive without a good reason.

### Fixed

- In a shallow clone, a merged pull request whose branch was deleted no longer shows as declined,
  and plan status follows the same rule. It is read from the pull request's record on `origin`, so
  it has no merge date, and a merged pull request whose branch still exists can still show as open.

## [0.7.4] - 2026-12-15

### Fixed

- In the Ledger review, the "code behind the fact" panel keeps the code readable when a fact lists
  many files, and the file list scrolls to the file being shown.
- On Windows, the embedded editor now remembers that you trusted a folder, so Claude Code and Codex
  stay enabled after a restart. Lantern stops the editor server an earlier run left behind, which
  used to push the editor to a new port each time, and when another program holds the port, Lantern
  keeps the same fallback port from one start to the next. The editor also starts when Lantern is
  launched from a terminal inside the embedded editor.

### Removed

- The Explain window, with its change explainers and quizzes, and the explanation panel of a file in
  the pull request review, which was switched off. Reasons for the files of a local change are
  written as before, and the `language.explainers` setting still sets their language. Explanations
  saved earlier stay in `.lantern/.project/explains/`; Lantern no longer reads them, and a saved key
  binding that names Explain is ignored.

## [0.7.3] - 2026-12-11

### Added

- The Ledger header has the "View PR" button of the review header, at the right of its first row.

### Changed

- `lantern-sync` refuses a Ledger code anchor whose symbol is only in an import or in code the pull
  request did not change, and a `.pr` record whose base is a commit hash instead of a branch.

### Fixed

- A pull request that was merged more than once under the same number now shows the files, line
  counts, diffs and file contents of every merge, not only the last one. Other pull requests merged
  in between are left out.
- Opening a fact in the Ledger lands on the code the fact is about. A method whose signature spans
  several lines is shown with its body, a method written with `private`, `static` or `override` is no
  longer mistaken for a call, and a name with no definition in the file lands on a line the pull
  request changed instead of the import.
- A file the pull request removes now shows its removed lines in the Ledger Diff and code drawer,
  instead of "The symbol is not in this file". The same goes for code removed from a file that stays.
- A big file whose diff is cut down to a few lines of context is read from the real file, so a fact
  anchored in it shows its code, and the Ledger says the code was not loaded instead of saying it is
  absent.

## [0.7.2] - 2026-12-10

### Changed

- Every file a pull request changes now appears in its Ledger: the facts are refused, and the check
  is red, while a changed file is anchored by no fact or ceremony.

## [0.7.1] - 2026-12-09

### Fixed

- The Ledger tab appears for a pull request whose `.facts` file is only on its remote branch (or in
  its merge result), not just when that branch is checked out.

## [0.7.0] - 2026-12-09

### Added

- Behaviour Ledger. A pull request that has a `.facts` file can be reviewed as a ledger: the facts
  are grouped by behaviour and take the whole review area. Open a fact to see its change inline,
  before and after, or open the code drawer beside the list to read the full file. Comment on a
  group, a fact, a diff line or a drawer line, and use Expand all diffs to open every diff at once.
  The arrow keys move through the list.
- A Flows switch beside the Ledger shows the pull request's flow, and the steps a fact belongs to
  light up.
- Pull request review in Settings, listed with the other settings categories as option cards:
  Guided PR Review, Ledger PR Review or Both.

### Changed

- Delegates write the record the chosen mode asks for: the flow, the ledger or both.
- When a pull request adopts a local record, that record's facts move to the pull request's record.

## [0.6.1] - 2026-12-04

### Fixed

- On Windows the sidebar shows a working Claude session on its project again when the session's
  folder and the saved project spell the path in different case (such as `c:\` and `C:\`), and a
  project saved in both spellings no longer stays hidden or is listed twice. "Resume latest" and
  agent runs find the project's session and folder the same way
  ([#120](https://github.com/MobileReality/lantern/issues/120)).
- On Windows a map setup or refresh whose areas reader timed out no longer leaves that reader
  running, which made the areas step fail when it cleaned up its scratch folder.
- On Windows the plan check names plan files with forward slashes, as on macOS and Linux.

### Changed

- The unit tests run on Windows too, and every pull request runs them there
  ([#125](https://github.com/MobileReality/lantern/issues/125)).

## [0.6.0] - 2026-12-03

### Added

- Crucial files. A pull request guide can name the files where the parts of the pull request
  join up. The review marks them in the guide list and shows a collapsible diagram above their
  code: the parts, their functions and who uses them, with one sentence on each and the details
  on hover. Click a part to jump to the line that calls it, or a function to jump to its own line.
- A Full view button beside Editor and Lantern while a pull request is reviewed.
- The pull request strip can be scrolled by dragging it or with the mouse wheel.

### Changed

- Lantern delegates mark the crucial files of their pull request and label the connections
  between its parts, and the map check fails a connection with no label.
- A guide step's highlight in the diff is one frame per block of changes.

### Security

- The packaging tooling's cross-spawn (7.1.2) and glob (14.0.7) were updated for
  GHSA-ghv9-86vm-4v8m and GHSA-qxr8-q827-836c. Both are dev-only and not shipped in the app.

## [0.5.1] - 2026-11-30

### Changed

- Dependency updates: Electron 45.4.1, DOMPurify 3.5.0 and marked 18.3.0 for the Markdown
  preview, and vscode-jsonrpc 10.0.1, plus newer lint, CI and documentation site tooling.

## [0.5.0] - 2026-11-30

### Added

- Guided pull request review. A pull request whose record has a guide opens as 1 to 8 steps in
  reading order, each with a short why and only its own changes. The steps replace the file list
  on the left, the diff of each file is in the middle, and the left and right arrow keys move
  through the files in guide order. The guide is there in every view, Macro included.
- Lantern delegates write a guide for every pull request they open, and the map check fails a
  record whose guide misses a change or names it twice. A guide that covers every change replaces
  the one-line reason per file.

### Changed

- The pull request card in the review screen folds to one line when the pull request has a guide.
  Open it with its toggle; Lantern remembers your choice for each pull request.
- The graph toolbar is tidier: Files, Macro and Flow are one switch, and Overview, States and
  Facts are panel buttons you can open from every view, not only from Macro.

### Fixed

- Server output lines that arrive together are recorded as one Diagnostics entry instead of one
  entry per line.
- A failed update check no longer logs a warning when the computer is asleep or offline.
- A diagnostics issue on GitHub is titled after its most serious entry.

## [0.4.5] - 2026-11-23

### Changed

- Dependency updates: DOMPurify 3.4.18 for the Markdown preview, plus newer lint and test
  tooling, and Vite 8 for the documentation site.
- Development builds (`pnpm start`) no longer open the protected credential vault, so they no
  longer ask for your macOS password at every start. Accounts added in a development build last
  for that session only. Set `LANTERN_DEV_VAULT=1` to use the real vault there. The installed app
  is unchanged.

## [0.4.4] - 2026-11-19

### Changed

- The Plans strip shows at most five plans that are not started or in progress. The rest are
  under **More**, and finished plans are under **Done**, each in its own list.

### Fixed

- Lantern finds a new release without you turning the update check off and on again. Besides the
  check at start and every four hours, it now also checks when your computer wakes, when the
  screen is unlocked and when you come back to its window, if the last check was more than 15
  minutes ago.

## [0.4.3] - 2026-11-19

### Fixed

- The Macro map is drawn once. On a project with a large area it could show two copies of the map
  on top of each other, at different zoom levels.
- Delegate runs no longer stop at the preflight check when your SSH config routes `bitbucket.org`
  or `github.com` through another host name (for example `ssh.bitbucket.org`).

## [0.4.2] - 2026-11-18

### Changed

- Dependency updates: Electron 45.3, the graph renderer (pixi.js 8.23), the Markdown renderer
  (marked 18.2), the icon theme for the file tree (material-icon-theme 5.40) and the language
  server connection (vscode-jsonrpc 10), plus newer test and build tooling.

### Fixed

- In the Macro map, the area overview no longer overlaps the feature tiles while you zoom in.

## [0.4.1] - 2026-11-16

### Changed

- Dependency updates: shiki 4 for syntax highlighting, and the build tooling on TypeScript 7 and
  the current GitHub Actions artifact steps.

### Fixed

- A pull request closed without a merge (declined on Bitbucket, closed on GitHub) no longer
  vanishes from Lantern when its branch is deleted. It stays as declined, on both hosts, and the
  strip keeps it for two days from when it was declined rather than from when it was opened.

## [0.4.0] - 2026-11-12

### Added

- A Linux x64 download, `Lantern-linux-x64.zip`. It is unsigned: extract it, make the file
  executable and run it.
- Every release now carries a `SHA256SUMS` file for its zips, so a download can be checked with
  `sha256sum -c`.
- The lantern command can be installed from Settings on Linux (a link in `~/.local/bin`) and on
  Windows (a `lantern.cmd` shim and a user PATH entry, no admin rights), not only on macOS.
- The Skills window lists the skills of the skill linker's catalogue when no repo is saved. Skills
  not yet installed in the project are marked, and attaching one links it first.

### Changed

- On Linux the window shows the Lantern icon, and the VS Code command is found in the usual Linux
  install locations (system packages, snap, flatpak and your PATH).
- On Windows and Linux, closing the last window quits Lantern unless a reachable tray icon keeps it
  running.

### Fixed

- Right-clicking or right-dragging the graph no longer selects a card or scrolls the view.

## [0.3.1] - 2026-11-10

### Added

- Automatic updates on macOS (Apple silicon): Lantern checks for a new release at start and every
  few hours, downloads in the background and installs only when no terminal or run started from
  Lantern would be ended. An update card shows when one is ready, "Check for Updates…" in the
  menu checks by hand, and a setting turns the checks off. On Windows a notice links to the
  release page.

### Changed

- Each release now also publishes the macOS build as `Lantern-mac-arm64.zip`, a copy of
  `Lantern-mac.zip`, for the updater. The `Lantern-mac.zip` link is unchanged.

## [0.3.0] - 2026-11-10

### Added

- Diagnostics: a local, bounded and redacted log of Lantern's own errors and crashes, shown live
  in a Diagnostics view. It records uncaught errors, renderer and child process crashes, IPC
  handler errors, VS Code server start, exit and health failures, and editor webview errors.
  After an unexpected close the next start shows a one-time notice. Report on GitHub opens a
  prefilled issue you can edit; Lantern sends nothing by itself.
- A redesigned review pane: a header with the file name, folder and line counts, line counts on
  each changed file row, a copy menu on right-click, arrow keys to step through files, and a new
  comment composer with intents and quick texts for each intent.

## [0.2.2] - 2026-11-10

### Security

- Updated js-yaml, the only vulnerable package shipped in the app, and brought the dev
  dependencies flagged by `pnpm audit` to a clean audit.
- Fixed code-scanning alerts in the renderer, the PR description parser, the settings model and
  the website heading helpers.

### Changed

- The package version now matches the release tags.
- CI builds on Linux, macOS and Windows, with e2e suites and coverage.
- Added a social preview image.

## [0.2.1] - 2026-11-09

### Added

- A CodeQL workflow and private vulnerability reporting.
- Issue template config and title defaults.
- A release workflow that publishes `Lantern-mac.zip` (Apple silicon, signed with a Developer ID
  certificate and notarized by Apple, so it opens without the unidentified-developer warning) and
  `Lantern-win-x64.zip` (not code-signed) to GitHub Releases.
- CODEOWNERS, release-notes categories, this changelog, README badges and Download sections.

## [0.2.0] - 2026-11-09

### What Lantern does

- Watches every AI assistant session across your harness and shows a live dashboard of each one:
  its project, state and last reply.
- Notifies you in the menu bar and with native notifications when a session finishes, needs
  approval or is waiting for input.
- Maps a project into a `.lantern/` folder (one record per file, with its role, purpose and
  relations) and draws it as a graph.
- Reviews pull requests and local changes with a file list, diffs and the graph, in review order,
  with a reason for each changed file.
- Generates maps, plans and explainers with Claude or Codex, with the output language chosen per
  project.
- Ships portable skills (`lantern-setup`, `lantern-sync`, `lantern-plan`, `lantern-delegate`)
  that any assistant can follow, and a `lantern` command to open a folder or a review from a
  terminal.

### Repository contents

- The source under the MIT License, with `CONTRIBUTING.md`, `SECURITY.md`,
  `CODE_OF_CONDUCT.md`, `TROUBLESHOOTING.md` and `THIRD_PARTY_NOTICES.md`.
- Documentation in `docs/`, published at https://docs.thelantern.dev.
- GitHub Actions workflows for CI and documentation deployment, with pinned actions and
  Dependabot.
- Issue templates and a pull request template.
- GitHub pull request state in the review view.

[Unreleased]: https://github.com/MobileReality/lantern/compare/v0.8.1...HEAD
[0.8.1]: https://github.com/MobileReality/lantern/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/MobileReality/lantern/compare/v0.7.4...v0.8.0
[0.7.4]: https://github.com/MobileReality/lantern/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/MobileReality/lantern/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/MobileReality/lantern/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/MobileReality/lantern/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/MobileReality/lantern/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/MobileReality/lantern/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/MobileReality/lantern/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/MobileReality/lantern/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/MobileReality/lantern/compare/v0.4.5...v0.5.0
[0.4.5]: https://github.com/MobileReality/lantern/compare/v0.4.4...v0.4.5
[0.4.4]: https://github.com/MobileReality/lantern/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/MobileReality/lantern/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/MobileReality/lantern/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/MobileReality/lantern/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/MobileReality/lantern/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/MobileReality/lantern/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/MobileReality/lantern/compare/v0.2.2...v0.3.0
[0.2.2]: https://github.com/MobileReality/lantern/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/MobileReality/lantern/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/MobileReality/lantern/releases/tag/v0.2.0
