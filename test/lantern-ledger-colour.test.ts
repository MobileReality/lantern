// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import { colourLines } from '../src/renderer/lib/lanternledgercolour';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';

const highlighted = vi.hoisted(() => ({ calls: [] as { lang: string | null; text: string }[][] }));

vi.mock('../src/renderer/lib/syntax-client', () => ({
  highlightBatch: async (items: { lang: string | null; text: string }[]) => {
    highlighted.calls.push(items);
    return items.map(({ text }) => text.split('\n').map((line) => `<span class="tok" style="color:#7aa2f7">${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`));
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
});
