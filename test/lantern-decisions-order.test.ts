// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { LanternAdr, PrimitiveEntry, PrimitivesSection } from '../src/main/lantern';
import { ADR_STATUS, PRIMITIVE_IMPORTANCE } from '../src/shared/lantern-kinds';
import type { LanternAdrStatus, PrimitiveImportance } from '../src/shared/lantern-kinds';
import { reconcile } from '../src/renderer/lib/lanternsections/decision-filter';
import { decisionsIn } from '../src/renderer/lib/lanternsections/registry';
import { mapOf } from './helpers/lantern-map';
import { NODES, cite, mount, openSection, overlay, q } from './helpers/lantern-sections';

const GROUPS = [
  { id: 'tests', label: 'Tests' },
  { id: 'app', label: 'App UI' },
  { id: 'rules', label: 'Shared rules' },
];

interface Spec {
  id: string;
  importance?: PrimitiveImportance;
  group?: string | null;
}

function prim({ id, importance = PRIMITIVE_IMPORTANCE.normal, group = null }: Spec): PrimitiveEntry {
  return { id, text: `Use ${id} for its job`, replaces: '', importance, group, cites: [cite('src/auth.ts')] };
}

function section(over: Partial<PrimitivesSection> & { id?: string } = {}): PrimitivesSection {
  const id = over.id ?? 'primitives';
  return { id, file: `.lantern/sections/${id}.section`, type: 'primitives', platform: null, title: null, intro: null, groups: [], primitives: [], notPrimitives: [], ...over };
}

function adr(slug: string, status: LanternAdrStatus, opened: string, over: Partial<LanternAdr> = {}): LanternAdr {
  return { slug, file: `.lantern/adr/${slug}.adr`, opened, status, supersededBy: null, features: [], cites: [cite('src/order.ts')], title: `Title of ${slug}`, doing: 'Do it', why: 'Because', notDoing: '', revisit: '', ...over };
}

const STRUCTURED = section({
  groups: GROUPS,
  primitives: [
    prim({ id: 'a-niche', importance: 'niche', group: 'tests' }),
    prim({ id: 'a-core', importance: 'core', group: 'tests' }),
    prim({ id: 'a-normal', group: 'tests' }),
    prim({ id: 'b-niche', importance: 'niche', group: 'app' }),
    prim({ id: 'b-normal', group: 'app' }),
    prim({ id: 'b-normal-2', group: 'app' }),
    prim({ id: 'free-niche', importance: 'niche' }),
    prim({ id: 'free-normal' }),
    prim({ id: 'z-core', importance: 'core', group: 'app' }),
    prim({ id: 'loose-core', importance: 'core' }),
  ],
  notPrimitives: [
    { id: 'dead-end', text: 'Nobody calls it', group: 'app', cites: [cite('src/old.ts', null, false)] },
    { id: 'plain-dead-end', text: 'No group here', group: null, cites: [cite('src/old.ts', null, false)] },
  ],
});

const ADRS = [adr('first-accepted', 'accepted', '2026-01-10'), adr('new-proposal', 'proposed', '2026-12-01'), adr('newest-accepted', 'accepted', '2026-12-10')];

const mountMap = (extra: Parameters<typeof mapOf>[0]) => {
  const root = mount(mapOf({ nodes: NODES, ...extra }));
  openSection(root, 'decisions');
  return root;
};

const shown = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-dec-key]')].filter((li) => !li.hidden).map((li) => li.dataset.decKey?.replace(/^[a-z]+:[^:]+:/, '').replace(/^adr:/, ''));
const bandIds = (root: HTMLElement) => [...overlay(root).querySelectorAll<HTMLElement>('[data-dec-group]')].map((g) => g.dataset.decGroup);
const bandKeys = (root: HTMLElement, band: string) => [...q(root, `[data-dec-group="${band}"]`).querySelectorAll<HTMLElement>('[data-dec-key]')].map((li) => li.dataset.decKey?.split(':').pop());
const headings = (root: HTMLElement) => [...overlay(root).querySelectorAll('.dx-group-head h3')].map((h) => h.textContent);
const search = (root: HTMLElement, value: string) => {
  const input = q(root, '[data-dec-filter]') as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const pick = (root: HTMLElement, name: 'kind' | 'importance', value: string) => {
  const input = q(root, `[name="${name}"][value="${value}"]`) as HTMLInputElement;
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};
const checked = (root: HTMLElement, name: string) => (q(root, `[name="${name}"]:checked`) as HTMLInputElement).value;
function shownIfPicked(root: HTMLElement, name: 'kind' | 'importance', value: string) {
  const before = checked(root, name);
  pick(root, name, value);
  const count = shown(root).length;
  pick(root, name, before);
  return count;
}
const countOf = (root: HTMLElement, attr: string, value: string) => q(root, `[${attr}="${value}"]`).textContent;
const disabled = (root: HTMLElement, name: string, value: string) => (q(root, `[name="${name}"][value="${value}"]`) as HTMLInputElement).disabled;

describe('decisions panel order', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('a map with core primitives and groups', () => {
    it('puts the decisions band first, then core, the groups in declared order, Other and not primitives', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      expect(bandIds(root)).toEqual(['adr', 'core', 'g:tests', 'g:app', 'other', 'notprim']);
      expect(headings(root)).toEqual(['Decisions', 'Core', 'Tests', 'App UI', 'Other', 'Not primitives']);
      expect(shown(root).slice(0, 3)).toEqual(['new-proposal', 'newest-accepted', 'first-accepted']);
      expect(shown(root).slice(3, 6)).toEqual(['a-core', 'z-core', 'loose-core']);
    });

    it('shows each entry once: a core entry is not repeated in its group', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      const all = shown(root);
      expect(new Set(all).size).toBe(all.length);
      expect(all).toHaveLength(STRUCTURED.primitives.length + STRUCTURED.notPrimitives.length + ADRS.length);
      expect(bandKeys(root, 'g:tests')).not.toContain('a-core');
    });

    it('keeps the map\'s order inside a level and puts niche entries last in their band', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      expect(bandKeys(root, 'core')).toEqual(['a-core', 'z-core', 'loose-core']);
      expect(bandKeys(root, 'g:tests')).toEqual(['a-normal', 'a-niche']);
      expect(bandKeys(root, 'g:app')).toEqual(['b-normal', 'b-normal-2', 'b-niche']);
      expect(bandKeys(root, 'other')).toEqual(['free-normal', 'free-niche']);
    });

    it('counts each group and labels it', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      const counts = [...overlay(root).querySelectorAll('.dx-group')].map((g) => [g.getAttribute('data-dec-group'), q(g as HTMLElement, '.dx-group-count').textContent]);
      expect(counts).toEqual([['adr', '3'], ['core', '3'], ['g:tests', '2'], ['g:app', '3'], ['other', '2'], ['notprim', '2']]);
    });

    it('names the group quietly on a core row and a not-primitive row, and nowhere else in a row', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      expect(q(root, '[data-dec-key="prim:primitives:a-core"] .dx-where').textContent).toBe('Tests');
      expect(q(root, '[data-dec-key="prim:primitives:z-core"] .dx-where').textContent).toBe('App UI');
      expect(q(root, '[data-dec-key="notprim:primitives:dead-end"] .dx-where').textContent).toBe('App UI');
      expect(root.querySelector('[data-dec-key="prim:primitives:loose-core"] .dx-where')).toBeNull();
      expect(root.querySelector('[data-dec-key="notprim:primitives:plain-dead-end"] .dx-where')).toBeNull();
      expect(root.querySelector('[data-dec-group^="g:"] .dx-where')).toBeNull();
      expect(q(root, '[data-dec-key="prim:primitives:a-normal"] .dx-detail').textContent).toContain('Tests');
    });

    it('marks core and niche rows by level and leaves normal ones unmarked', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      const level = (id: string) => q(root, `[data-dec-key="prim:primitives:${id}"] .dx-entry`).getAttribute('data-dec-importance');
      expect([level('a-core'), level('a-niche'), level('a-normal')]).toEqual(['core', 'niche', null]);
    });

    it('explains core and niche in one sentence on the core heading and the importance filter', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      const tip = q(root, '[data-dec-group="core"] h3').dataset.tip ?? '';
      expect(tip).toMatch(/^Core primitives .* niche ones .*\.$/);
      expect(q(root, '.dx-importance').dataset.tip).toBe(tip);
    });

    it('finds an entry by the label of its group', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      search(root, 'shared rules');
      expect(shown(root)).toEqual([]);
      search(root, 'app ui');
      expect(shown(root)).toEqual(['z-core', 'b-normal', 'b-normal-2', 'b-niche', 'dead-end']);
    });

    it('leaves a group with only core entries without a heading', () => {
      const onlyCore = section({ groups: GROUPS, primitives: [prim({ id: 'solo', importance: 'core', group: 'rules' }), prim({ id: 'plain', group: 'tests' })] });
      const root = mountMap({ sections: [onlyCore] });
      expect(bandIds(root)).toEqual(['core', 'g:tests']);
    });

    it('treats a group the section did not declare as no group', () => {
      const stray = section({ groups: GROUPS, primitives: [prim({ id: 'lost', group: 'ghost' }), prim({ id: 'found', group: 'tests' })] });
      const root = mountMap({ sections: [stray] });
      expect(bandIds(root)).toEqual(['g:tests', 'other']);
      expect(bandKeys(root, 'other')).toEqual(['lost']);
    });

    it('merges groups of the same id from several sections under one heading, in the order they were declared', () => {
      const web = section({ id: 'web', groups: [{ id: 'app', label: 'App UI' }, { id: 'tests', label: 'Tests' }], primitives: [prim({ id: 'w1', group: 'tests' }), prim({ id: 'w2', group: 'app' })] });
      const desktop = section({ id: 'desktop', groups: [{ id: 'tests', label: 'Test rules' }, { id: 'ipc', label: 'IPC' }], primitives: [prim({ id: 'd1', group: 'tests' }), prim({ id: 'd2', group: 'ipc' })] });
      const root = mountMap({ sections: [web, desktop] });
      expect(bandIds(root)).toEqual(['g:app', 'g:tests', 'g:ipc']);
      expect(headings(root)).toEqual(['App UI', 'Tests', 'IPC']);
      expect(bandKeys(root, 'g:tests')).toEqual(['w1', 'd1']);
    });
  });

  describe('a map with no groups and no levels', () => {
    const PLAIN = section({ primitives: [prim({ id: 'one' }), prim({ id: 'two' })], notPrimitives: [{ id: 'old', text: 'Dead', group: null, cites: [cite('src/old.ts', null, false)] }] });

    it('looks as before: decisions, primitives, not primitives, no Other, no Core', () => {
      const root = mountMap({ sections: [PLAIN], adrs: ADRS });
      expect(bandIds(root)).toEqual(['adr', 'prim', 'notprim']);
      expect(headings(root)).toEqual(['Decisions', 'Primitives', 'Not primitives']);
      expect(root.querySelector('.dx-where')).toBeNull();
      expect(root.querySelector('[data-dec-importance]')).toBeNull();
    });

    it('adds no importance control', () => {
      const root = mountMap({ sections: [PLAIN], adrs: ADRS });
      expect(root.querySelector('.dx-importance')).toBeNull();
      expect(root.querySelectorAll('.dx-kinds .dx-kind')).toHaveLength(4);
    });

    it('has no empty heading even when only primitives exist', () => {
      const root = mountMap({ sections: [section({ primitives: [prim({ id: 'one' })] })] });
      expect(bandIds(root)).toEqual(['prim']);
      expect(root.querySelector('.dx-kinds')).toBeNull();
      expect(root.querySelector('.dx-importance')).toBeNull();
    });
  });

  describe('a map with levels but no groups', () => {
    const LEVELS = section({ primitives: [prim({ id: 'quiet', importance: 'niche' }), prim({ id: 'plain' }), prim({ id: 'big', importance: 'core' })] });

    it('shows the core band, then the rest as Primitives with niche last', () => {
      const root = mountMap({ sections: [LEVELS] });
      expect(bandIds(root)).toEqual(['core', 'prim']);
      expect(headings(root)).toEqual(['Core', 'Primitives']);
      expect(bandKeys(root, 'prim')).toEqual(['plain', 'quiet']);
      expect(root.querySelector('.dx-importance')).not.toBeNull();
    });
  });

  describe('a map with niche entries but no core', () => {
    it('keeps decisions first and moves niche entries to the end of the primitives', () => {
      const only = section({ primitives: [prim({ id: 'rare', importance: 'niche' }), prim({ id: 'usual' })] });
      const root = mountMap({ sections: [only], adrs: ADRS });
      expect(bandIds(root)).toEqual(['adr', 'prim']);
      expect(bandKeys(root, 'prim')).toEqual(['usual', 'rare']);
    });
  });

  describe('decisions', () => {
    it('orders them by status, then newest opened first, and carries no importance', () => {
      const all = [
        adr('old-deprecated', 'deprecated', '2026-12-30'),
        adr('old-superseded', 'superseded', '2026-02-01', { supersededBy: 'newest-accepted' }),
        adr('first-accepted', 'accepted', '2026-01-10'),
        adr('newest-accepted', 'accepted', '2026-12-10'),
        adr('new-proposal', 'proposed', '2026-12-01'),
        adr('older-proposal', 'proposed', '2026-03-01'),
        adr('later-superseded', 'superseded', '2026-11-01', { supersededBy: 'newest-accepted' }),
      ];
      const root = mountMap({ adrs: all });
      expect(bandKeys(root, 'adr')).toEqual(['new-proposal', 'older-proposal', 'newest-accepted', 'first-accepted', 'later-superseded', 'old-superseded', 'old-deprecated']);
      expect(root.querySelector('.dx-entry[data-dec-kind="adr"][data-dec-importance]')).toBeNull();
    });

    it('keeps the map\'s order for decisions with the same status and date', () => {
      const root = mountMap({ adrs: [adr('b-second', 'accepted', '2026-05-05'), adr('a-first', 'accepted', '2026-05-05')] });
      expect(bandKeys(root, 'adr')).toEqual(['b-second', 'a-first']);
    });

    it('marks superseded and deprecated ones as quieter, and the others not', () => {
      const root = mountMap({ adrs: [adr('live', 'accepted', '2026-01-01'), adr('gone', 'superseded', '2026-01-01'), adr('stale', 'deprecated', '2026-01-01'), adr('idea', 'proposed', '2026-01-01')] });
      const quiet = (slug: string) => q(root, `[data-dec-key="adr:${slug}"] .dx-entry`).hasAttribute('data-dec-quiet');
      expect([quiet('live'), quiet('gone'), quiet('stale'), quiet('idea')]).toEqual([false, true, true, false]);
    });

    it('does not group decisions by status, only orders them', () => {
      const root = mountMap({ adrs: [adr('x', 'accepted', '2026-01-01'), adr('y', 'proposed', '2026-01-01')] });
      expect(bandIds(root)).toEqual(['adr']);
    });
  });

  describe('the importance filter', () => {
    it('appears beside the kind chips only when the map has levels, with a count per level', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      expect([...root.querySelectorAll('.dx-importance .dx-kind')].map((c) => c.textContent)).toEqual(['Any 15', 'Core 3', 'Normal 4', 'Niche 3']);
    });

    it('shows only the primitives of the chosen level, with the other kinds disabled and their counts at zero', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      pick(root, 'importance', 'core');
      expect(shown(root)).toEqual(['a-core', 'z-core', 'loose-core']);
      expect(bandIds(root).filter((id) => !q(root, `[data-dec-group="${id}"]`).hidden)).toEqual(['core']);
      expect(disabled(root, 'kind', 'adr')).toBe(true);
      expect(disabled(root, 'kind', 'notprim')).toBe(true);
      expect(disabled(root, 'kind', 'prim')).toBe(false);
      expect(disabled(root, 'kind', 'all')).toBe(false);
      expect(countOf(root, 'data-dec-count', 'all')).toBe('3');
      expect(countOf(root, 'data-dec-count', 'prim')).toBe('3');
      expect(countOf(root, 'data-dec-count', 'adr')).toBe('0');
      expect(countOf(root, 'data-dec-count', 'notprim')).toBe('0');
    });

    it('cannot be combined with decisions or not primitives: the level chips are disabled there', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      pick(root, 'kind', 'adr');
      expect(['core', 'normal', 'niche'].map((v) => disabled(root, 'importance', v))).toEqual([true, true, true]);
      expect(disabled(root, 'importance', 'any')).toBe(false);
      pick(root, 'kind', 'notprim');
      expect(disabled(root, 'importance', 'core')).toBe(true);
      pick(root, 'kind', 'prim');
      expect(['core', 'normal', 'niche'].map((v) => disabled(root, 'importance', v))).toEqual([false, false, false]);
    });

    it('works together with the kind and the search, and every count matches what that choice shows', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      pick(root, 'kind', 'prim');
      pick(root, 'importance', 'niche');
      expect(shown(root)).toEqual(['a-niche', 'b-niche', 'free-niche']);
      search(root, 'free');
      expect(shown(root)).toEqual(['free-niche']);
      for (const level of ['any', 'core', 'normal', 'niche']) expect(countOf(root, 'data-dec-importance-count', level), `level ${level}`).toBe(String(shownIfPicked(root, 'importance', level)));
      for (const kind of ['all', 'prim']) expect(countOf(root, 'data-dec-count', kind), `kind ${kind}`).toBe(String(shownIfPicked(root, 'kind', kind)));
      expect(['any', 'core', 'normal', 'niche'].map((level) => countOf(root, 'data-dec-importance-count', level))).toEqual(['2', '0', '1', '1']);
      expect(countOf(root, 'data-dec-count', 'all')).toBe('1');
    });

    it('keeps the group counts in step with what the filter hides', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      pick(root, 'importance', 'niche');
      expect(q(root, '[data-dec-group="g:tests"] .dx-group-count').textContent).toBe('1');
      expect(q(root, '[data-dec-group="g:app"] .dx-group-count').textContent).toBe('1');
      expect(q(root, '[data-dec-group="core"]').hidden).toBe(true);
      expect(q(root, '[data-dec-group="adr"]').hidden).toBe(true);
    });

    it('is remembered when the panel is closed and opened again', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      pick(root, 'importance', 'core');
      openSection(root, 'decisions');
      openSection(root, 'decisions');
      expect((q(root, '[name="importance"][value="core"]') as HTMLInputElement).checked).toBe(true);
      expect(shown(root)).toEqual(['a-core', 'z-core', 'loose-core']);
    });

    it('drops a level that cannot apply to the kind it is restored with', () => {
      const entries = decisionsIn(mapOf({ nodes: NODES, sections: [STRUCTURED], adrs: ADRS }), '', new Set());
      expect(reconcile({ query: '', kind: 'adr', importance: 'core' }, entries)).toEqual({ query: '', kind: 'adr', importance: 'any' });
      expect(reconcile({ query: '', kind: 'notprim', importance: 'niche' }, entries)).toEqual({ query: '', kind: 'notprim', importance: 'any' });
      expect(reconcile({ query: '', kind: 'prim', importance: 'niche' }, entries)).toEqual({ query: '', kind: 'prim', importance: 'niche' });
    });

    it('drops a level the map does not have, and a kind it does not have', () => {
      const entries = decisionsIn(mapOf({ nodes: NODES, sections: [section({ primitives: [prim({ id: 'one' })] })] }), '', new Set());
      expect(reconcile({ query: 'x', kind: 'adr', importance: 'core' }, entries)).toEqual({ query: 'x', kind: 'all', importance: 'any' });
    });
  });

  describe('when nothing is shown', () => {
    const NAMED = section({ groups: GROUPS, primitives: [prim({ id: 'big', importance: 'core', group: 'tests' }), prim({ id: 'small', group: 'app' })] });

    it('blames the search when the search itself matches nothing', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      search(root, 'zzz');
      expect(q(root, '.dx-empty').hidden).toBe(false);
      expect(q(root, '.dx-empty-title').textContent).toBe('Nothing matches \u201czzz\u201d.');
      expect(q(root, '.dx-empty-hint').textContent).toContain('Try a file path');
      expect(root.querySelectorAll('.dx-empty [data-dec-clear]')).toHaveLength(0);
    });

    it('names the kind filter when it hides matches the search finds, and clears it', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'kind', 'prim');
      search(root, 'Title of first');
      expect(q(root, '.dx-empty').hidden).toBe(false);
      expect(q(root, '.dx-empty-title').textContent).toBe('Nothing in Primitives matches \u201cTitle of first\u201d.');
      expect(q(root, '.dx-empty-hint').textContent).toBe('1 entry matches outside this filter.');
      const buttons = [...root.querySelectorAll<HTMLElement>('.dx-empty [data-dec-clear]')];
      expect(buttons.map((b) => [b.dataset.decClear, b.textContent])).toEqual([['kind', 'Show all kinds']]);
      buttons[0].click();
      expect(q(root, '.dx-empty').hidden).toBe(true);
      expect(shown(root)).toEqual(['first-accepted']);
      expect((q(root, '[name="kind"][value="all"]') as HTMLInputElement).checked).toBe(true);
      expect((q(root, '[data-dec-filter]') as HTMLInputElement).value).toBe('Title of first');
    });

    it('names the importance filter when it hides matches, and clears it', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'importance', 'core');
      search(root, 'small');
      expect(q(root, '.dx-empty-title').textContent).toBe('Nothing in Core matches \u201csmall\u201d.');
      expect(q(root, '.dx-empty-hint').textContent).toBe('1 entry matches outside this filter.');
      const buttons = [...root.querySelectorAll<HTMLElement>('.dx-empty [data-dec-clear]')];
      expect(buttons.map((b) => [b.dataset.decClear, b.textContent])).toEqual([['importance', 'Any importance']]);
      buttons[0].click();
      expect(shown(root)).toEqual(['small']);
      expect((q(root, '[name="importance"][value="any"]') as HTMLInputElement).checked).toBe(true);
    });

    it('names both filters when both are on, and offers to clear either one', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'kind', 'prim');
      pick(root, 'importance', 'core');
      search(root, 'small');
      expect(q(root, '.dx-empty-title').textContent).toBe('Nothing in Primitives\u2002\u00b7\u2002Core matches \u201csmall\u201d.');
      const buttons = [...root.querySelectorAll<HTMLElement>('.dx-empty [data-dec-clear]')];
      expect(buttons.map((b) => b.dataset.decClear)).toEqual(['importance', 'kind']);
      buttons[0].click();
      expect(shown(root)).toEqual(['small']);
      expect((q(root, '[name="kind"][value="prim"]') as HTMLInputElement).checked).toBe(true);
    });

    it('says how many entries match outside the filter, in the plural too', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'kind', 'prim');
      search(root, 'Title of');
      expect(q(root, '.dx-empty-hint').textContent).toBe('3 entries match outside this filter.');
    });

    it('keeps the clear button in place when the search loses focus, so a click on it is not lost', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'importance', 'core');
      search(root, 'small');
      const button = q(root, '.dx-empty [data-dec-clear]');
      q(root, '[data-dec-filter]').dispatchEvent(new Event('change', { bubbles: true }));
      expect(q(root, '.dx-empty [data-dec-clear]')).toBe(button);
      search(root, 'smal');
      expect(q(root, '.dx-empty [data-dec-clear]')).toBe(button);
    });

    it('does not show the empty text while anything is shown', () => {
      const root = mountMap({ sections: [NAMED], adrs: ADRS });
      pick(root, 'importance', 'core');
      expect(q(root, '.dx-empty').hidden).toBe(true);
      expect(q(root, '.dx-empty-actions').children).toHaveLength(0);
    });
  });

  describe('the group headings', () => {
    it('hold the filter bar\'s height so they stay visible under it while the rows scroll', () => {
      const root = mountMap({ sections: [STRUCTURED], adrs: ADRS });
      expect(q(root, '.sx-body').style.getPropertyValue('--dx-filter-h')).toMatch(/^\d+(\.\d+)?px$/);
    });
  });
});
