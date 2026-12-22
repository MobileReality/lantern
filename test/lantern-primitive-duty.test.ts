import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', 'skills', file), 'utf8');

const RULE = [
  '**Registering a shared capability is a duty.** A new function or module of your own change that is used from two or',
  'more source files (tests not counted) gets a `prim` entry in the same change, or the existing entry it widens is',
  'expanded. The only way out is a stated reason that holds by the "Intentionality" test of `lantern-primitives` (for',
  'example plain data plumbing no later change would reach for), written in the Report and the PR body; "to save budget",',
  '"not asked for" and "small project" are not reasons. A helper private to one file needs neither an entry nor a reason.',
].join(' ');

const flat = (text: string) => text.replace(/\s+/g, ' ');
const between = (text: string, from: string, to: string) => flat(text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from) + from.length)));

const protocol = read('lantern-delegate/protocol.md');
const primitives = read('lantern-primitives/SKILL.md');

describe('registering a shared capability is a duty', () => {
  it('states one rule word for word in the protocol and the primitives skill', () => {
    expect(flat(protocol)).toContain(RULE);
    expect(flat(primitives)).toContain(RULE);
  });

  it('leaves no text that makes the entry optional', () => {
    expect(flat(protocol)).not.toContain('you may add or expand a `prim`');
    expect(flat(primitives)).not.toContain('not yet an entry');
  });

  it('is pointed at by the record step, the Report list and the map section of the protocol', () => {
    expect(between(protocol, '**What you used:**', '**A brief with `Plan:')).toContain('the registering duty');
    expect(between(protocol, '## Report', '## When the map has primitives or ADRs')).toContain('the registering duty');
    expect(flat(protocol.slice(protocol.indexOf('## When the map has primitives or ADRs')))).toContain('the registering duty');
  });

  it('is watched by the review that runs before the entries are written', () => {
    expect(between(protocol, '2. Spawn a reviewer', '3. Green? Stop.')).toContain('name the shared symbols you will register as primitives, or your reason not to');
    const reviewing = between(read('lantern-code-reviewer/SKILL.md'), '## 3a.', '## 4.');
    expect(reviewing).toContain('used from two or more source files (tests not counted)');
    expect(reviewing).toContain('is a non-blocking finding the author settles before writing the record');
  });
});

describe('a reviewer reads its skills with the Read tool', () => {
  it.each(['lantern-delegate/agents/reviewer.md', 'lantern-delegate-complex/agents/reviewer-complex.md', 'lantern-delegate/protocol.md'])('%s says so', (file) => {
    expect(flat(read(file))).toContain('with the Read tool, one call per file: `cat` or any Bash output does not count and the review is thrown away');
  });
});

describe('the brief carries what the lookup printed', () => {
  it('names every primitive and ADR by id in Context', () => {
    const skill = read('lantern-delegate/SKILL.md');
    expect(between(skill, '## Context', '## Verify')).toContain('every primitive and ADR `decisions.mjs` printed');
    expect(flat(skill)).toContain('name in `Context` every primitive and ADR it printed, by id, not only one that conflicts');
  });
});
