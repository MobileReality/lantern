// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import { TURN_TIMEOUT_MS, colourLines } from '../src/renderer/lib/lanternledgercolour';
import { segmentEl } from '../src/renderer/lib/lanternledgerlines';
import type { LedgerRow } from '../src/renderer/lib/lanternledgerdiff';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';

const highlighted = vi.hoisted(() => ({ calls: [] as { lang: string | null; text: string }[][], inFlight: 0, silent: 0 }));

vi.mock('../src/renderer/lib/syntax-client', () => ({
  highlightBatch: async (items: { lang: string | null; text: string }[]) => {
    highlighted.calls.push(items);
    if (highlighted.silent > 0) {
      highlighted.silent -= 1;
      return new Promise<string[][]>(() => {});
    }
    const escape = (line: string) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (highlighted.inFlight >= 8) return items.map(({ text }) => text.split('\n').map(escape));
    highlighted.inFlight += 1;
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    highlighted.inFlight -= 1;
    return items.map(({ text }) => text.split('\n').map((line) => `<span class="tok" style="color:#7aa2f7">${escape(line)}</span>`));
  },
}));

const DRAG = 'src/renderer/lib/dragscroll.ts';
const DRAG_DIFF = ['@@ -1,5 +1,7 @@', ' export function mountDragScroll(host) {', '   let startX = 0;', '-  scrollBy(1);', '+  function move(ev) {', '+    strip.scrollLeft = startLeft - (ev.clientX - startX);', '+  }', ' }', ' export const DRAG_THRESHOLD = 4;'].join('\n');
const DRAG_TEXT = ['export function mountDragScroll(host) {', '  let startX = 0;', '  function move(ev) {', '    strip.scrollLeft = startLeft - (ev.clientX - startX);', '  }', '}', 'export const DRAG_THRESHOLD = 4;'].join('\n');
const mounted: LedgerView[] = [];

function present(): LedgerRead {
  const res = parseFacts(fs.readFileSync(path.join(__dirname, 'fixtures', '117.facts'), 'utf8'));
  if (!res.doc) throw new Error(res.error);
  return { present: true, ok: true, doc: res.doc as LedgerDoc };
}

function mount(diff: string, file: string) {
  const view = createLedgerView({
    pr: '117',
    project: '/demo',
    readDiff: async (_pr, name) => ({ ok: true, diff: name === DRAG ? diff : '', truncated: false, binary: false }),
    readFile: async () => ({ ok: true, text: file, truncated: false, binary: false, version: 'branch' }),
  });
  mounted.push(view);
  document.body.append(view.el);
  Object.defineProperty(view.el.querySelector('.lt-ledger-drawer'), 'clientWidth', { value: 900, configurable: true });
  view.show(present());
  return view;
}

afterEach(() => {
  mounted.splice(0).forEach((v) => { v.dispose(); });
  document.body.replaceChildren();
  highlighted.calls.length = 0;
});

describe('syntax colour on Ledger code lines', () => {
  it('colours the lines of an inline diff of a TypeScript file and keeps the anchored mark and the text', async () => {
    const view = mount(DRAG_DIFF, DRAG_TEXT);
    (view.el.querySelector('[data-ledger-diff="drag.scrolls"]') as HTMLElement).click();
    const box = () => view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-src .tok')).not.toBeNull());
    expect(highlighted.calls.flat().every((item) => item.lang === 'typescript')).toBe(true);
    const removed = box().querySelector('.lt-ledger-line.is-removed .lt-ledger-src') as HTMLElement;
    expect(removed.textContent).toBe('  scrollBy(1);');
    expect(removed.querySelector('.tok')?.getAttribute('style')).toContain('color');
    expect(box().querySelector('.lt-ledger-line.is-added .lt-ledger-src')?.textContent).toBe('  function move(ev) {');
    const lines = [...box().querySelectorAll('.lt-ledger-line')];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line.querySelector('.lt-ledger-src .tok')).not.toBeNull();
  });

  it('colours the Code drawer and leaves the anchored line marked', async () => {
    const view = mount(DRAG_DIFF, DRAG_TEXT);
    (view.el.querySelector('[data-ledger-code="drag.threshold"]') as HTMLElement).click();
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-anchored .lt-ledger-src .tok')).not.toBeNull());
    const anchored = drawer.querySelector('.lt-ledger-line.is-anchored') as HTMLElement;
    expect(anchored.querySelector('.lt-ledger-src')?.textContent).toContain('DRAG_THRESHOLD');
  });

  it('leaves a file with an unknown language as plain text', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="lt-ledger-line is-added"><code class="lt-ledger-src">a &lt; b</code></div>';
    document.body.append(root);
    await colourLines(root, 'notes.xyz');
    expect(highlighted.calls).toEqual([]);
    expect(root.querySelector('.lt-ledger-src')?.innerHTML).toBe('a &lt; b');
  });

  it('colours every segment drawn at once, even past the number the highlighter takes in flight', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const row = (at: number): LedgerRow => ({ kind: '+', old: null, now: at, at, text: `const value${at} = ${at};` });
    const parts = Array.from({ length: 14 }, (_, at) => segmentEl({ file: 'src/a.ts', fresh: false, rows: [row(at + 1)] }, [row(at + 1)]));
    host.append(...parts);
    for (const part of parts) void colourLines(part, 'src/a.ts');
    await vi.waitFor(() => { for (const part of parts) expect(part.querySelector('.lt-ledger-src .tok')).not.toBeNull(); });
    parts.forEach((part, at) => { expect(part.querySelector('.lt-ledger-src')?.textContent).toBe(`const value${at + 1} = ${at + 1};`); });
  });

  it('does not start colouring when a segment is only built', async () => {
    const row: LedgerRow = { kind: '+', old: null, now: 1, at: 1, text: 'const a = 1;' };
    segmentEl({ file: 'src/a.ts', fresh: false, rows: [row] }, [row]);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(highlighted.calls).toEqual([]);
  });

  it('frees a highlight turn when the worker never replies, leaving those lines plain', async () => {
    vi.useFakeTimers();
    try {
      const rootOf = (at: number) => {
        const root = document.createElement('div');
        root.innerHTML = `<div class="lt-ledger-line is-added"><code class="lt-ledger-src">const v${at} = ${at};</code></div>`;
        document.body.append(root);
        return root;
      };
      highlighted.silent = 2;
      const stuck = [rootOf(1), rootOf(2)];
      const waiting = rootOf(3);
      const all = Promise.all([...stuck, waiting].map((root) => colourLines(root, 'src/a.ts')));
      await vi.advanceTimersByTimeAsync(100);
      expect(highlighted.calls).toHaveLength(2);
      expect(waiting.querySelector('.tok')).toBeNull();
      await vi.advanceTimersByTimeAsync(TURN_TIMEOUT_MS);
      await all;
      expect(highlighted.calls).toHaveLength(3);
      expect(waiting.querySelector('.lt-ledger-src .tok')).not.toBeNull();
      for (const root of stuck) expect(root.querySelector('.lt-ledger-src')?.innerHTML).toMatch(/^const v\d = \d;$/);
    } finally {
      vi.useRealTimers();
    }
  });
});
