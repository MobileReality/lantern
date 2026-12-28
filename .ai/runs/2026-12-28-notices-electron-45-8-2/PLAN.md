# Name Electron 45.8.2 in the third-party notices

Unattended run: plan unreviewed. Stacked on PR #250.

## Tasks

| Step | What | Status |
|---|---|---|
| 1 | Two version replacements in THIRD_PARTY_NOTICES.md | todo |
| 2 | Re-map package.json, PR record | todo |

## Validation

- `pnpm install --frozen-lockfile`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm exec vitest run test/licences.test.ts`

## Non-goals

Versions, lockfiles, tests, source, CHANGELOG.md.
