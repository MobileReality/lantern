// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternRelation } from '../src/main/lantern';
import { SHOW_DELAY_MS, installTooltips } from '../src/renderer/tooltip';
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

const tipEl = () => document.getElementById('lt-tip') as HTMLElement;
const over = (el: Element) => el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: 10, clientY: 10 }));
const out = (el: Element, to: Element | null) => el.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: to }));

beforeAll(() => {
  installTooltips();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', measureText: (value: string) => ({ width: value.length * GLYPH }) } as never);
});

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const child of [...document.body.children]) if (child.id !== 'lt-tip') child.remove();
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
    const svg = view.el.querySelector('.lt-crucial-map svg');
    expect(svg).not.toBeNull();
    const part = view.el.querySelector('.lt-crucial-part rect.part');
    expect(Number(part?.getAttribute('width'))).toBeGreaterThanOrEqual(`${'x'.repeat(30)}.ts`.length * GLYPH);
    expect(Number(svg?.getAttribute('width'))).toBeGreaterThan(Number(part?.getAttribute('width')));
    expect(view.el.querySelector('.lt-crucial-why')?.textContent).toBe('run joins the helper into one call.');
    expect(view.el.textContent).not.toMatch(/hub/i);
  });

  it('shows the label and line in the shared tooltip on hover and hides them on leave', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    vi.useFakeTimers();
    expect(view.el.querySelector('.lt-crucial-tip')).toBeNull();
    const part = view.el.querySelector('.lt-crucial-part') as SVGGElement;
    const box = part.querySelector('rect.part') as SVGRectElement;
    over(box);
    vi.advanceTimersByTime(SHOW_DELAY_MS);
    expect(tipEl().hidden).toBe(false);
    expect(tipEl().querySelector('.lt-crucial-card')?.textContent).toContain('Builds the thing that run returns');
    expect(tipEl().textContent).toContain('src/helper.ts · new · line 6');
    expect(box.getAttribute('aria-describedby')).toBe('lt-tip');
    out(box, null);
    expect(tipEl().hidden).toBe(true);
  });

  it('shows the function row and the user in the shared tooltip too', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    vi.useFakeTimers();
    const fn = view.el.querySelector('.lt-crucial-fn[data-fn="run()"]') as SVGGElement;
    over(fn);
    vi.advanceTimersByTime(SHOW_DELAY_MS);
    expect(tipEl().textContent).toContain('run()');
    expect(tipEl().textContent).toContain('line 4');
    const user = view.el.querySelector('.lt-crucial-user') as SVGGElement;
    over(user);
    expect(tipEl().textContent).toContain('Starts the app');
  });

  it('names what it draws and focuses only what does something', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    const part = view.el.querySelector('.lt-crucial-part') as SVGGElement;
    expect(part.getAttribute('role')).toBe('button');
    expect(part.getAttribute('aria-label')).toContain('Builds the thing that run returns');
    const fn = view.el.querySelector('.lt-crucial-fn[data-fn="run()"]') as SVGGElement;
    expect(fn.getAttribute('role')).toBe('button');
    expect(fn.getAttribute('aria-label')).toContain('line 4');
    expect(view.el.querySelector('.lt-crucial-fn:not([data-fn="run()"])')?.hasAttribute('tabindex') ?? false).toBe(false);
    const user = view.el.querySelector('.lt-crucial-user') as SVGGElement;
    expect(user.hasAttribute('tabindex')).toBe(false);
    expect(user.getAttribute('aria-label')).toContain('Starts the app');
    expect(view.el.querySelector('.lt-crucial-name')?.getAttribute('tabindex')).toBe('0');
    expect(view.el.querySelector('.lt-crucial-name')?.getAttribute('aria-label')).toContain('run joins the helper into one call.');
  });

  it('does not group calls into functions when the diff was truncated', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ({ ...ok, truncated: true })), jump: vi.fn() });
    document.body.append(view.el);
    await flush();
    expect(view.el.querySelectorAll('.lt-crucial-part')).toHaveLength(1);
    expect(view.el.querySelector('.lt-crucial-fn[data-fn="run()"]')).toBeNull();
    expect(view.el.querySelector('.lt-crucial-fnname')).toBeNull();
    expect(view.el.querySelectorAll('.lt-crucial-fn .fnbox.plain')).toHaveLength(1);
  });

  it('removes itself on dispose', async () => {
    const view = createCrucialView(entry(), { pr: PR, readDiff: vi.fn(async () => ok), jump: vi.fn() });
    document.body.append(view.el);
    view.dispose();
    expect(document.querySelector('.lt-crucial')).toBeNull();
  });
});

describe('collapsing the diagram', () => {
  const headOf = (root: Element) => root.querySelector('.lt-crucial-head') as HTMLButtonElement;
  const mount = (readDiff = vi.fn(async () => ok), jump = vi.fn()) => {
    const view = createCrucialView(entry(), { pr: PR, readDiff, jump });
    document.body.append(view.el);
    return view;
  };

  it('starts expanded, with the header naming the file and labelling the region', async () => {
    const view = mount();
    await flush();
    const head = headOf(view.el);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(head.textContent).toContain('\u25c6');
    expect(head.textContent).toContain('run.ts');
    const region = view.el.querySelector('[role="region"]') as HTMLElement;
    expect(region.getAttribute('aria-labelledby')).toBe(head.id);
    expect(view.el.querySelector('.lt-crucial-map svg')).not.toBeNull();
  });

  it('hides the diagram and the sentence on collapse and keeps the header', async () => {
    const view = mount();
    await flush();
    headOf(view.el).click();
    expect(headOf(view.el).getAttribute('aria-expanded')).toBe('false');
    expect((view.el.querySelector('.lt-crucial-body') as HTMLElement).hidden).toBe(true);
    expect(view.el.querySelector('.lt-crucial-head')).not.toBeNull();
  });

  it('remembers the choice for the next file, and draws nothing while collapsed', async () => {
    const first = mount();
    await flush();
    headOf(first.el).click();
    first.dispose();
    const readDiff = vi.fn(async () => ok);
    const second = mount(readDiff);
    await flush();
    expect(headOf(second.el).getAttribute('aria-expanded')).toBe('false');
    expect(second.el.querySelector('.lt-crucial-map svg')).toBeNull();
    expect(readDiff).not.toHaveBeenCalled();
  });

  it('draws it on expand, and a part click still jumps', async () => {
    localStorage.setItem('lantern.crucialOpen', '0');
    const jump = vi.fn();
    const view = mount(vi.fn(async () => ok), jump);
    await flush();
    headOf(view.el).click();
    await flush();
    expect(headOf(view.el).getAttribute('aria-expanded')).toBe('true');
    const part = view.el.querySelector('.lt-crucial-part') as SVGGElement;
    expect(part).not.toBeNull();
    part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(jump).toHaveBeenCalledWith(6);
    expect(localStorage.getItem('lantern.crucialOpen')).toBe('1');
  });

  it('opens by default when storage cannot be read', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const view = mount();
    await flush();
    expect(headOf(view.el).getAttribute('aria-expanded')).toBe('true');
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

  it('unfolds the unchanged region that holds the call line, then flashes its row', async () => {
    const folded = [
      `--- a/${CRUCIAL_PATH}`,
      `+++ b/${CRUCIAL_PATH}`,
      '@@ -1,12 +1,13 @@',
      "+import { helperThing } from './helper';",
      " import { other } from './other';",
      ' ',
      ' export function run() {',
      '   const x = 1;',
      '   const y = 2;',
      '   return helperThing(x + y);',
      ' }',
      ' ',
      ' // tail a',
      ' // tail b',
      ' // tail c',
      '+// end',
    ].join('\n');
    const readDiff = vi.fn(async () => ({ ...ok, diff: folded }));
    const pane = createReviewPane({ readDiff, onStep: vi.fn() });
    document.body.append(pane.el);
    pane.prefer('diff');
    pane.show({ pr: PR, path: CRUCIAL_PATH, crucial: entry() });
    await flush();
    const lines = () => [...pane.el.querySelectorAll('.rv-code .cl')].map((r) => r.querySelectorAll('.ln')[1]?.textContent);
    expect(lines()).not.toContain('7');
    const part = pane.el.querySelector('.lt-crucial-part') as SVGGElement;
    part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const flashed = pane.el.querySelectorAll('.cl.lt-crucial-flash');
    expect(flashed).toHaveLength(1);
    expect(flashed[0].querySelectorAll('.ln')[1].textContent).toBe('7');
    expect(flashed[0].textContent).toContain('return helperThing(x + y)');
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
