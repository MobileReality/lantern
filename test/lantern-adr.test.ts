import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { load } from '../src/main/lantern';

let root: string;

function put(rel: string, text: string) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
}

function adr(slug: string, lines: string[]) {
  put(`.lantern/adr/${slug}.adr`, ['lantern-adr 1', `# ${slug}`, ...lines, ''].join('\n'));
}

function adrTexts(slug: string, text: Record<string, string>) {
  put(`.lantern/lang/en/adr/${slug}.json`, JSON.stringify({ text }));
}

beforeEach(() => {
  root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-adr-')));
  put('.lantern/map/.lantern', 'lantern 1\n# .\n\nsrc.ts . service b9eb0b2b9c09\n');
  put('.lantern/features', 'map-setup\n');
  put('src.ts', 'export {};\n');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('ADRs in the loaded map', () => {
  it('loads two ADRs, one superseded by the other, with their texts and links', async () => {
    adr('keep-decisions-in-docs', ['#opened 2026-11-01', '#status superseded keep-decisions-in-files', 'feature map-setup']);
    adrTexts('keep-decisions-in-docs', { title: 'Decisions live in docs', doing: 'Write them in docs/adr', why: 'Easy to find', 'not-doing': 'A wiki' });
    adr('keep-decisions-in-files', ['#opened 2026-12-15', '#status accepted', 'feature map-setup', 'file src.ts#nothing', 'file gone.ts']);
    adrTexts('keep-decisions-in-files', { title: 'Decisions live in .lantern', doing: 'One file per decision', why: 'The app reads them', revisit: 'When files get too many' });

    const data = await load(root);

    expect(data.adrs.map((a) => [a.slug, a.status, a.supersededBy])).toEqual([
      ['keep-decisions-in-docs', 'superseded', 'keep-decisions-in-files'],
      ['keep-decisions-in-files', 'accepted', null],
    ]);
    const [old, current] = data.adrs;
    expect(old).toMatchObject({ opened: '2026-11-01', title: 'Decisions live in docs', doing: 'Write them in docs/adr', why: 'Easy to find', notDoing: 'A wiki', revisit: '', features: ['map-setup'], cites: [] });
    expect(current).toMatchObject({ opened: '2026-12-15', title: 'Decisions live in .lantern', notDoing: '', revisit: 'When files get too many', features: ['map-setup'] });
    expect(current.cites).toEqual([
      { path: 'src.ts', symbol: 'nothing', mapped: true },
      { path: 'gone.ts', symbol: null, mapped: false },
    ]);
  });

  it('turns a bad ADR into a warning and keeps the good one', async () => {
    adr('good-one', ['#opened 2026-12-15', '#status proposed']);
    adrTexts('good-one', { title: 'Good', doing: 'It', why: 'Because' });
    adr('bad-date', ['#opened 2026-13-40', '#status accepted']);
    put('.lantern/adr/Bad_Name.adr', 'not an adr\n');

    const data = await load(root);

    expect(data.adrs.map((a) => a.slug)).toEqual(['good-one']);
    expect(data.warnings.some((w) => w.includes('bad-date.adr:3') && w.includes('ADR skipped'))).toBe(true);
    expect(data.warnings.some((w) => w.includes('Bad_Name.adr'))).toBe(true);
  });

  it('warns about a missing required text, an unknown feature and an unknown superseder, and still loads it', async () => {
    adr('lonely', ['#opened 2026-12-15', '#status superseded nobody', 'feature missing-one']);

    const data = await load(root);

    expect(data.adrs).toHaveLength(1);
    expect(data.adrs[0]).toMatchObject({ supersededBy: null, features: [], title: '' });
    expect(data.warnings.join('\n')).toContain('superseded by "nobody"');
    expect(data.warnings.join('\n')).toContain('unknown feature "missing-one"');
    expect(data.warnings.join('\n')).toContain('no text for "title"');
  });

  it('has no ADRs when the folder is absent', async () => {
    const data = await load(root);
    expect(data.adrs).toEqual([]);
    expect(data.warnings.filter((w) => w.includes('.lantern/adr'))).toEqual([]);
  });

  it('warns when a file stands where the ADR folder should be, and still loads the map', async () => {
    put('.lantern/adr', 'not a folder\n');

    const data = await load(root);

    expect(data.adrs).toEqual([]);
    expect(data.warnings.filter((w) => w.startsWith('.lantern/adr:'))).toHaveLength(1);
    expect(data.nodes.map((n) => n.path)).toContain('src.ts');
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('warns when the ADR folder cannot be read', async () => {
    adr('hidden-one', ['#opened 2026-12-15', '#status proposed']);
    const folder = path.join(root, '.lantern/adr');
    fs.chmodSync(folder, 0o000);
    try {
      const data = await load(root);
      expect(data.adrs).toEqual([]);
      expect(data.warnings.some((w) => w.startsWith('.lantern/adr:') && w.includes('EACCES'))).toBe(true);
    } finally {
      fs.chmodSync(folder, 0o755);
    }
  });
});
