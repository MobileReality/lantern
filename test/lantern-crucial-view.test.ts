// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternRelation } from '../src/main/lantern';
import { createCrucialView, newSideText } from '../src/renderer/lib/lanterncrucial';
import type { CrucialEntry } from '../src/renderer/lib/lanterncrucial';
import { createReviewPane } from '../src/renderer/lib/lanternreview';

const CRUCIAL_PATH = 'src/run.ts';
const PR = '12';

const DIFF = [
  `--- a/${CRUCIAL_PATH}`,
  `+++ b/${CRUCIAL_PATH}`,
  '@@ -1,4 +1,7 @@',
  "+import { helperThing } from './helper';",
  " import { other } from './other';",
  ' ',
  ' export function run() {',
  '+  const a = 1;',
  '+  return helperThing(a);',
  ' }',
].join('\n');

const WORKING_TREE = ['// older file', '// with more lines', '', "import { helperThing } from './helper';", '', '', '', 'export function run() {', '  return helperThing(1);', '}'].join('\n');

const relations: LanternRelation[] = [{ from: CRUCIAL_PATH, arrow: '=', to: 'src/helper.ts', ext: null, symbol: 'helperThing', label: 'Builds the thing that run returns' }];
const incoming: LanternRelation[] = [{ from: 'src/app.ts', arrow: '=', to: CRUCIAL_PATH, ext: null, symbol: 'run', label: 'Starts the app' }];

function entry(): CrucialEntry {
  return {
    entry: { path: CRUCIAL_PATH, why: 'run joins the helper into one call.' },
    files: [
      { path: CRUCIAL_PATH, kind: 'modified', mapped: true },
      { path: 'src/helper.ts', kind: 'added', mapped: true },
    ],
    relations,
    incoming,
  };
}

const GLYPH = 10;

const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

const ok = { ok: true, diff: DIFF, truncated: false, binary: false } as const;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (value: string) => ({ width: value.length * GLYPH }) } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('the crucial file diagram', () => {
  it('rebuilds the new side of the file from the diff, line for line', () => {
    const text = newSideText(DIFF).split('\n');
    expect(text[0]).toContain('helperThing');
    expect(text[5]).toContain('return helperThing(a)');
  });

  it('draws boxes at least as wide as their measured names', async () => {
    const wide = entry();
    const target = `src/${'x'.repeat(30)}.ts`;
    wide.relations = [{ ...relations[0], to: target }];
    wide.files = [wide.files[0], { path: target, kind: 'added', mapped: true }];
    const view = createCrucialView(wide, { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    const svg = view.el.querySelector('svg');
    expect(svg).not.toBeNull();
    const part = view.el.querySelector('.lt-crucial-part rect.part');
    expect(Number(part?.getAttribute('width'))).toBeGreaterThanOrEqual(`${'x'.repeat(30)}.ts`.length * GLYPH);
    expect(Number(svg?.getAttribute('width'))).toBeGreaterThan(Number(part?.getAttribute('width')));
    expect(view.el.querySelector('.lt-crucial-why')?.textContent).toBe('run joins the helper into one call.');
    expect(view.el.textContent).not.toMatch(/hub/i);
  });

  it('shows the label and line on hover and hides them on leave', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    const tip = view.el.querySelector<HTMLElement>('.lt-crucial-tip');
    expect(tip?.hidden).toBe(true);
    const part = view.el.querySelector('.lt-crucial-part') as SVGGElement;
    part.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.hidden).toBe(false);
    expect(tip?.textContent).toContain('Builds the thing that run returns');
    expect(tip?.textContent).toContain('src/helper.ts · new · line 6');
    part.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tip?.hidden).toBe(true);
  });

  it('shows the function row and the user in the tooltip too', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    const tip = view.el.querySelector<HTMLElement>('.lt-crucial-tip');
    const fn = view.el.querySelector('.lt-crucial-fn[data-fn="run()"]') as SVGGElement;
    fn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.textContent).toContain('run()');
    expect(tip?.textContent).toContain('line 4');
    const user = view.el.querySelector('.lt-crucial-user') as SVGGElement;
    user.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tip?.textContent).toContain('Starts the app');
  });

  it('removes itself on dispose', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    view.dispose();
    expect(document.querySelector('.lt-crucial')).toBeNull();
  });
});

describe('the diagram in the review pane', () => {
  it('flashes the diff row of the PR-version line, not the working-tree one', async () => {
    const readDiff = vi.fn(async () => ok);
    const readFile = vi.fn(async () => ({ path: CRUCIAL_PATH, exists: true, text: WORKING_TREE }) as never);
    const pane = createReviewPane({ readDiff, readFile, onStep: vi.fn() });
    document.body.append(pane.el);
    pane.prefer('diff');
    pane.show({ pr: PR, path: CRUCIAL_PATH, crucial: entry() });
    await flush();
    const part = pane.el.querySelector('.lt-crucial-part') as SVGGElement;
    expect(part).not.toBeNull();
    part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const flashed = pane.el.querySelectorAll('.cl.lt-crucial-flash');
    expect(flashed).toHaveLength(1);
    expect(flashed[0].querySelectorAll('.ln')[1].textContent).toBe('6');
    expect(flashed[0].textContent).toContain('return helperThing(a)');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalledWith(CRUCIAL_PATH, expect.anything());
  });

  it('mounts nothing for a file that is not crucial, and drops it when leaving', async () => {
    const pane = createReviewPane({ readDiff: vi.fn(async () => ok), onStep: vi.fn() });
    document.body.append(pane.el);
    pane.prefer('diff');
    pane.show({ pr: PR, path: 'src/other.ts' });
    await flush();
    expect(pane.el.querySelector('.lt-crucial')).toBeNull();
    pane.show({ pr: PR, path: CRUCIAL_PATH, crucial: entry() });
    await flush();
    expect(pane.el.querySelectorAll('.lt-crucial')).toHaveLength(1);
    pane.show({ pr: PR, path: 'src/other.ts' });
    expect(pane.el.querySelector('.lt-crucial')).toBeNull();
  });
});
