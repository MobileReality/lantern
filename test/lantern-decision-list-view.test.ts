// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { LanternAdr, LanternMap, LanternPr, PrimitivesSection } from '../src/main/lantern';
import type { LedgerRead } from '../src/shared/lantern-facts';
import { ADR_ACTION, PRIMITIVE_USE } from '../src/shared/lantern-kinds';
import { mountLanternView } from '../src/renderer/lib/lanternview';
import type { ViewOptions } from '../src/renderer/lib/lanternview';
import { mapOf, node, pr } from './helpers/lantern-map';
import { cite } from './helpers/lantern-sections';

const SECTION: PrimitivesSection = {
  id: 'primitives',
  file: '.lantern/sections/primitives.section',
  type: 'primitives',
  platform: null,
  title: null,
  intro: null,
  groups: [],
  primitives: ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf'].map((id) => ({ id, text: `Use ${id}`, replaces: '', importance: 'normal' as const, group: null, cites: [cite('src/a.ts', null)] })),
  notPrimitives: [],
};

const ADR: LanternAdr = { slug: 'keep-it-small', file: '.lantern/adr/keep-it-small.adr', opened: '2026-12-01', status: 'accepted', supersededBy: null, features: [], cites: [cite('src/a.ts', null)], title: 'Keep it small', doing: 'Do less', why: 'Less breaks less', notDoing: '', revisit: '' };

const refs: Pick<LanternPr, 'primitives' | 'adrs'> = { primitives: SECTION.primitives.map((p) => ({ use: PRIMITIVE_USE.used, id: p.id })), adrs: [{ action: ADR_ACTION.added, slug: ADR.slug }] };
const mounted: ReturnType<typeof mountLanternView>[] = [];

afterEach(() => {
  for (const view of mounted.splice(0)) view.dispose();
  document.body.replaceChildren();
});

function open(extra: Partial<LanternPr>, opts: ViewOptions = {}) {
  const record = pr('9', { files: [], ...refs, ...extra });
  const map: LanternMap = mapOf({ nodes: [node('src/a.ts', 'service')], prs: [record], sections: [SECTION], adrs: [ADR] });
  const root = document.createElement('div');
  document.body.appendChild(root);
  mounted.push(mountLanternView(root, map, { pr: record.id, ...opts }));
  return root;
}

const side = (root: HTMLElement) => root.querySelector('.lt-side:not(.lt-overview)') as HTMLElement;
const shown = (scope: ParentNode) => [...scope.querySelectorAll<HTMLElement>('.lt-decision')].filter((row) => !row.hidden);

describe('decisions of a pull request in the left panel', () => {
  it('sit right under the title card of a pull request with no files, before the file list', () => {
    const root = open({});
    const head = side(root).querySelector('.pr-head') as HTMLElement;
    const list = side(root).querySelector('.lt-decisions') as HTMLElement;
    expect(head.nextElementSibling?.contains(list)).toBe(true);
    expect(list.querySelector('.lt-decisions-count')?.textContent).toBe('8');
    expect(shown(list).map((row) => row.dataset.decId)).toEqual([ADR.slug, 'alpha', 'bravo', 'charlie', 'delta']);
  });

  it('are there for a local comparison, and for a record that lists no primitive, none', () => {
    expect(side(open({ source: 'local' })).querySelector('.lt-decisions')).not.toBeNull();
    const bare = open({ primitives: undefined, adrs: undefined });
    expect(side(bare).querySelector('.lt-decisions')).toBeNull();
    expect(side(bare).querySelector('[data-decisions-slot]')).toBeNull();
  });

  it('stay when the overview card is folded away', () => {
    const root = open({});
    const before = side(root).querySelector('.pr-head')?.getAttribute('data-open');
    (side(root).querySelector('.pr-head-toggle') as HTMLElement).click();
    expect(side(root).querySelector('.pr-head')?.getAttribute('data-open')).not.toBe(before);
    expect(side(root).querySelector('.lt-decisions')).not.toBeNull();
  });

  it('open the entry in the Decisions panel, expanded', () => {
    const root = open({});
    (side(root).querySelector('[data-dec-id="echo"] .lt-decision-open') as HTMLElement).click();
    const panel = root.querySelector('.lt-overlay') as HTMLElement;
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('[data-dec-key="prim:primitives:echo"] details')?.hasAttribute('open')).toBe(true);
  });
});

describe('decisions of a pull request in the ledger', () => {
  const facts: LedgerRead = { present: true, ok: true, doc: { id: '9', title: 'PR 9 title', url: '', branch: 'feat/pr-9', base: 'main', head: 'a'.repeat(40), purpose: 'It does a thing.', facts: [] } };

  async function ledger(read: LedgerRead) {
    const root = open({}, { readPrFacts: async () => read });
    await new Promise((resolve) => setTimeout(resolve, 0));
    (root.querySelector('button[data-view="ledger"]') as HTMLElement).click();
    return root;
  }

  it('are in the ledger page, after the purpose and before the summary of facts', async () => {
    const root = await ledger(facts);
    const page = root.querySelector('.lt-ledger-page') as HTMLElement;
    const children = [...(page.firstElementChild as HTMLElement).children].map((c) => c.className.split(' ')[0]);
    expect(children.slice(-2)).toEqual(['lt-ledger-purpose', 'lt-decisions']);
    expect(page.querySelector('.lt-ledger-summary')).not.toBeNull();
    expect(shown(page)).toHaveLength(5);
  });

  it('are in the ledger even when the facts cannot be read', async () => {
    const root = await ledger({ present: true, ok: false, error: 'broken' });
    expect(root.querySelector('.lt-ledger-error')?.textContent).toContain('broken');
    expect(root.querySelector('.lt-ledger .lt-decisions')).not.toBeNull();
  });

  it('open the entry in the Decisions panel from the ledger', async () => {
    const root = await ledger(facts);
    (root.querySelector(`.lt-ledger [data-dec-id="${ADR.slug}"] .lt-decision-open`) as HTMLElement).click();
    const panel = root.querySelector('.lt-overlay') as HTMLElement;
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('[data-dec-key="adr:keep-it-small"] details')?.hasAttribute('open')).toBe(true);
  });
});
