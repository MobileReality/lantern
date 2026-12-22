# Handoff

Plan unreviewed (unattended run). See PLAN.md.

## State

- semver 7.5.2 and 7.8.5 -> 7.8.6 by two overrides; lru-cache 6 and yallist 4 left the shipped set.
- website: hast-util-raw 9.1.0 -> 9.2.2 (lockfile only, in rehype-raw's range) brings parse5 8.1.1.
- plist stays 3.1.1: 5.x and 6.x export no default, and @electron/osx-sign, @electron/packager and
  @electron/universal all use `import plist from 'plist'`, so they fail to load. The advisory is in
  `parseBinary`, added in 5.0.0; 3.1.1 has no binary parser.
- `plist>@xmldom/xmldom` stays: plist 3.1.1 allows 0.9.10, and xmldom below 0.9.12 has advisories.
- `libc:` lines that pnpm 10.28.0 drops on a re-resolve were put back in both lockfiles.
