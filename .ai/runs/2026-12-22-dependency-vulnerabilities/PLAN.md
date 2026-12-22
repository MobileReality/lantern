# Remove semver, plist and parse5 vulnerabilities

## Tasks

| # | Step | Status |
|---|---|---|
| 1 | Root: overrides for semver (osx-sign, vtsls language-service) and plist (osx-sign, packager, universal), lockfile, notices | todo |
| 2 | website: move hast-util-raw to a release that requires parse5 8 | todo |
| 3 | Prove plist parse/build through the parents on Node 22; verify, review, map, PR | todo |

## Validation

- `pnpm audit`; `pnpm audit --ignore-workspace` in website/
- `pnpm install --frozen-lockfile --ignore-scripts` in both
- `pnpm typecheck`, `pnpm lint`, website `pnpm build`, language-server tests, full `pnpm test` once

## Non-goals

No other version moves, no Dependabot PRs, no workflow changes, no signing or publishing.
