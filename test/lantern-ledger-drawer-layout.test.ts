// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';
import { createLedgerDrawer } from '../src/renderer/lib/lanternledgercode';

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');

function declarations(selector: string): Map<string, string> {
  const escaped = selector.replace(/[.-]/g, (c) => `\\${c}`);
  const match = new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  if (!match) throw new Error(`no rule for ${selector}`);
  return new Map(
    match[1]
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const at = part.indexOf(':');
        return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as [string, string];
      }),
  );
}

const ANCHORS = 26;
const mounted: LedgerView[] = [];

function manyAnchors(): LedgerRead {
  const rows = Array.from({ length: ANCHORS }, (_, at) => `@ src/file${at}.ts`);
  const text = ['lantern-facts 1', '# 9', '#title Remove explain', '#branch feat/x', '', 'fact ~ tidy.rule rules domain agent app', '#say The rule holds.', '#was It held before.', '#why Because.', ...rows].join('\n');
  const res = parseFacts(text);
  if (!res.doc) throw new Error(res.error);
  return { present: true, ok: true, doc: res.doc };
}

afterEach(() => {
  for (const view of mounted.splice(0)) view.dispose();
  document.body.replaceChildren();
});

describe('the code behind the fact, with many anchors', () => {
  it('lists every anchor in a bounded, scrollable list that never grows the drawer past its share', async () => {
    const view = createLedgerView({
      pr: '9',
      project: '/demo',
      readDiff: async () => ({ ok: true, diff: '@@ -1,1 +1,1 @@\n-a\n+b', truncated: false, binary: false }),
      readFile: async () => ({ ok: true, text: 'b', truncated: false, binary: false, version: 'branch' }),
    });
    mounted.push(view);
    document.body.append(view.el);
    view.show(manyAnchors());
    (view.el.querySelector('[data-ledger-code="tidy.rule"]') as HTMLElement).click();
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-code')?.textContent).not.toContain('Loading the code'));

    expect(drawer.querySelectorAll('.lt-ledger-anchors > li')).toHaveLength(ANCHORS);

    const anchors = declarations('.lt-ledger-anchors');
    expect(anchors.get('max-height')).toBe('min(14rem, 30vh)');
    expect(anchors.get('overflow-y') ?? anchors.get('overflow')).toBe('auto');
    expect(anchors.get('flex')).toBe('none');
  });

  it('lets the drawer body fill the drawer so the code pane can grow into it', () => {
    expect(declarations('.lt-ledger-drawer-body').get('flex')).toBe('1');
  });

  it('keeps the code pane from shrinking below a readable height', () => {
    const code = declarations('.lt-ledger-code');
    const flex = (code.get('flex') ?? '').split(/\s+/);
    expect(flex.slice(0, 2)).toEqual(['1', '0']);
    expect(flex[2]).toMatch(/^\d+(\.\d+)?rem$/);
    expect(code.get('overflow')).toBe('auto');
  });
});

describe('the current anchor row in a long list', () => {
  const PICKED = 19;
  const OTHER = 3;

  it('scrolls the opened anchor row into view, nearest, and again when another is picked', async () => {
    const calls: { row: Element; arg: unknown }[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, arg?: unknown) {
      calls.push({ row: this, arg });
    };
    try {
      const fact = manyAnchors().doc?.facts[0];
      if (!fact) throw new Error('no fact');
      const file = async () => ({ changed: false, rows: [], text: 'b', oldText: null, partial: false, cut: false, gone: false, clipped: false });
      const drawer = createLedgerDrawer({ file });
      document.body.append(drawer.el);
      drawer.open(fact, `src/file${PICKED}.ts`);
      await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
      const rows = [...drawer.el.querySelectorAll('.lt-ledger-anchors button')];
      expect(rows[PICKED].getAttribute('aria-current')).toBe('true');
      expect(calls.at(-1)?.row).toBe(rows[PICKED]);
      expect(calls.at(-1)?.arg).toEqual({ block: 'nearest' });

      calls.length = 0;
      (rows[OTHER] as HTMLElement).click();
      await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
      expect(rows[OTHER].getAttribute('aria-current')).toBe('true');
      expect(calls.at(-1)?.row).toBe(rows[OTHER]);
      expect(calls.at(-1)?.arg).toEqual({ block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
