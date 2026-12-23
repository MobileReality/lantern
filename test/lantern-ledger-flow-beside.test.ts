// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternFlowStory } from '../src/main/lantern';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { PrFileDiff } from '../src/main/lantern-prdiff';
import type { PrFile } from '../src/main/lantern-prfile';
import type { MacroLoad } from '../src/main/lantern-macro-load';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { MACRO_MIN_FILES } from '../src/renderer/lib/lanternmacro';
import { compareId } from '../src/shared/local-review';
import { touchedSteps } from '../src/renderer/lib/lanternledgerflow';
import { mountLanternView } from '../src/renderer/lib/lanternview';
import { macroFixtureBlocks, macroFixtureView, repoFeatureTexts } from './helpers/lantern-macro-fixture';
import { mapOf, node, pr } from './helpers/lantern-map';

const DRAG = 'src/renderer/lib/dragscroll.ts';
const STRIP = 'src/renderer/lib/lanternprs.ts';
const STYLE = 'src/renderer/lantern-prs.css';
const FLOW: LanternFlowStory[] = [
  {
    title: 'Reaching a pull request far along the strip',
    steps: [
      { kind: 'actor', text: 'A reviewer with many open pull requests' },
      { kind: 'action', text: 'drags the chip strip sideways', files: [DRAG] },
      { kind: 'subject', text: 'the strip of pull request chips', files: [STRIP] },
    ],
    below: [
      { kind: 'interaction', text: 'Can reach later chips without clicking' },
      { kind: 'consequence', old: 'Only clicks moved the strip', new: 'Dragging moves it', files: [STYLE] },
    ],
  },
];
const ACTION = '0:steps:1';
const SUBJECT = '0:steps:2';
const CONSEQUENCE = '0:below:1';
const FILES = [DRAG, STRIP, STYLE].map((file) => ({ path: file, kind: 'modified' as const, mapped: true }));
const BIG = Array.from({ length: MACRO_MIN_FILES + 1 }, (_, i) => node(`src/f${i}.ts`, 'util'));
const macroLoad: MacroLoad = { ok: true, view: macroFixtureView(), texts: repoFeatureTexts(), blockByPath: macroFixtureBlocks(), minStrongEdge: 8 };
const views: ReturnType<typeof mountLanternView>[] = [];

function docOf(id: string): LedgerDoc {
  const res = parseFacts(fs.readFileSync(path.join(__dirname, 'fixtures', `${id}.facts`), 'utf8'));
  if (!res.doc) throw new Error(res.error);
  return res.doc;
}

const present = (id: string): LedgerRead => ({ present: true, ok: true, doc: docOf(id) });
const diffOf = async (): Promise<PrFileDiff> => ({ ok: true, diff: '', truncated: false, binary: false });
const fileOf = async (): Promise<PrFile> => ({ ok: true, text: '', truncated: false, binary: false, version: 'branch' });

function open(flow: LanternFlowStory[] | null, extra: Parameters<typeof mountLanternView>[2] = {}, nodes = [node('src/a.ts', 'service')]) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const map = mapOf({ nodes, prs: [pr('117', { files: FILES, ...(flow ? { flow } : {}) })] });
  const view = mountLanternView(root, map, { pr: '117', project: '/demo', readPrFacts: async () => present('117'), readPrDiff: diffOf, readPrFile: fileOf, ...extra });
  views.push(view);
  return root;
}

async function openLedger(flow: LanternFlowStory[] | null = FLOW, extra: Parameters<typeof mountLanternView>[2] = {}, nodes?: ReturnType<typeof node>[]) {
  const root = open(flow, extra, nodes);
  await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
  click(root, '[data-view="ledger"]');
  return root;
}

const click = (root: ParentNode, selector: string) => (root.querySelector(selector) as HTMLElement).click();
const main = (root: ParentNode) => root.querySelector('.lt-main') as HTMLElement;
const flowHost = (root: ParentNode) => root.querySelector('.lt-flow') as HTMLElement;
const ledgerHost = (root: ParentNode) => root.querySelector('.lt-ledger-host') as HTMLElement;
const keysOf = (root: ParentNode, cls: string) => [...root.querySelectorAll<HTMLElement>(`.lt-flow-step.${cls}`)].map((step) => step.dataset.flowKey);
const lit = (root: ParentNode) => keysOf(root, 'lt-flow-touched');
const dimmed = (root: ParentNode) => keysOf(root, 'lt-flow-dim');
const hover = (root: ParentNode, fact: string) => {
  (root.querySelector(`[data-fact="${fact}"] .lt-ledger-now`) as HTMLElement).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
};
const unhover = (root: ParentNode) => {
  (root.querySelector('.lt-ledger') as HTMLElement).dispatchEvent(new MouseEvent('mouseleave'));
};
const press = (key: string) => {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  views.splice(0).forEach((view) => { view.dispose(); });
  document.body.replaceChildren();
});

describe('the Flow beside the Ledger', () => {
  it('offers a Flow switch inside the Ledger only, off by default, with the Flow still hidden', async () => {
    const root = open(FLOW);
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    expect(root.querySelector('[data-beside-flow]')).toBeNull();
    click(root, '[data-view="ledger"]');
    const toggle = root.querySelector('[data-beside-flow]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(flowHost(root).hidden).toBe(true);
    expect(main(root).classList.contains('lt-ledger-split')).toBe(false);
    click(root, '[data-view="files"]');
    expect(root.querySelector('[data-beside-flow]')).toBeNull();
  });

  it('labels the switch Flows', async () => {
    const root = await openLedger();
    expect((root.querySelector('[data-beside-flow]') as HTMLElement).textContent).toBe('Flows');
  });

  it('sits the Flows switch in the view group beside the Ledger tab and accents only the active view', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    const group = root.querySelector('.lt-segs') as HTMLElement;
    const toggle = group.querySelector('[data-beside-flow]') as HTMLElement;
    expect(toggle.previousElementSibling).toBe(group.querySelector('[data-view="ledger"]'));
    expect(root.querySelector('.lt-prctx.lt-beside')).toBeNull();
    expect((group.querySelector('[data-view="flow"]') as HTMLElement).getAttribute('aria-pressed')).toBe('false');
    expect((group.querySelector('[data-view="ledger"]') as HTMLElement).getAttribute('aria-pressed')).toBe('true');
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern.css'), 'utf8');
    expect(css.match(/\.lt-seg-pr \{[^}]*\}/)?.[0]).not.toContain('--lt-pr-open');
    expect(css.match(/\.lt-seg-pr\[aria-pressed="true"\] \{[^}]*\}/)?.[0]).toContain('--lt-pr-open');
  });

  it('puts the Ledger on the left and the Flow on the right, both shown at once', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    expect(main(root).classList.contains('lt-ledger-split')).toBe(true);
    expect(ledgerHost(root).hidden).toBe(false);
    expect(flowHost(root).hidden).toBe(false);
    expect(root.querySelectorAll('.lt-ledger-fact').length).toBeGreaterThan(0);
    expect(flowHost(root).querySelectorAll('.lt-flow-step')).toHaveLength(5);
    expect(ledgerHost(root).compareDocumentPosition(flowHost(root)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((root.querySelector('[data-beside-flow]') as HTMLElement).getAttribute('aria-pressed')).toBe('true');
    click(root, '[data-beside-flow]');
    expect(flowHost(root).hidden).toBe(true);
    expect(main(root).classList.contains('lt-ledger-split')).toBe(false);
  });

  it('keeps the Flow beside the Ledger on the next visit, as the grouping is kept', async () => {
    const first = await openLedger();
    click(first, '[data-beside-flow]');
    expect(localStorage.getItem('lantern.ledger.flow')).toBe('on');
    const second = await openLedger();
    expect(flowHost(second).hidden).toBe(false);
    expect(main(second).classList.contains('lt-ledger-split')).toBe(true);
    click(second, '[data-beside-flow]');
    expect(localStorage.getItem('lantern.ledger.flow')).toBe('off');
  });

  it('leaves the Flow view as it was when the Ledger is not shown', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    click(root, '[data-view="flow"]');
    expect(main(root).classList.contains('lt-ledger-split')).toBe(false);
    expect(main(root).classList.contains('lt-flow-on')).toBe(true);
    expect(flowHost(root).hidden).toBe(false);
    expect(ledgerHost(root).hidden).toBe(true);
    expect(root.querySelector('[data-beside-flow]')).toBeNull();
    expect(dimmed(root)).toEqual([]);
  });

  it('shows the Ledger full width and offers no Flow switch when the pull request has no flow', async () => {
    localStorage.setItem('lantern.ledger.flow', 'on');
    const withFlow = await openLedger();
    expect(withFlow.querySelector('[data-beside-flow]')).not.toBeNull();
    const root = await openLedger(null);
    expect(root.querySelector('[data-beside-flow]')).toBeNull();
    expect(main(root).classList.contains('lt-ledger-split')).toBe(false);
    expect(flowHost(root).hidden).toBe(true);
    expect(ledgerHost(root).hidden).toBe(false);
    expect(root.querySelectorAll('.lt-ledger-fact').length).toBeGreaterThan(0);
  });
});

describe('the left panel while the Ledger is shown', () => {
  const toggle = (root: ParentNode) => root.querySelector<HTMLButtonElement>('.lt-overview-slot button[data-overview]') as HTMLButtonElement;
  const drawer = (root: ParentNode) => root.querySelector<HTMLElement>('.lt-side.lt-overview') as HTMLElement;
  const big = () => [node('src/a.ts', 'service'), ...BIG];
  const withMacro = { readMacro: () => Promise.resolve(macroLoad) };

  it('closes the Overview, disables its toggle with the reason and refuses to open it', async () => {
    const root = await openLedger(FLOW, withMacro, big());
    expect(toggle(root).disabled).toBe(true);
    expect(drawer(root).hidden).toBe(true);
    expect(toggle(root).getAttribute('aria-expanded')).toBe('false');
    const reason = root.querySelector<HTMLElement>('.lt-overview-held');
    expect(reason?.dataset.tip).toBe('Closed while the Ledger is shown: the Ledger already carries that UI');
    toggle(root).click();
    expect(drawer(root).hidden).toBe(true);
  });

  it('gives the Overview back as it was: open when it was open, shut when it was shut', async () => {
    const root = open(FLOW, withMacro, big());
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    expect(toggle(root).disabled).toBe(false);
    toggle(root).click();
    expect(drawer(root).hidden).toBe(false);
    click(root, '[data-view="ledger"]');
    expect(drawer(root).hidden).toBe(true);
    click(root, '[data-view="files"]');
    expect(toggle(root).disabled).toBe(false);
    expect(drawer(root).hidden).toBe(false);
    expect(toggle(root).getAttribute('aria-expanded')).toBe('true');
    toggle(root).click();
    click(root, '[data-view="ledger"]');
    click(root, '[data-view="files"]');
    expect(drawer(root).hidden).toBe(true);
    expect(toggle(root).disabled).toBe(false);
  });
});

describe('the Flow steps a fact touches', () => {
  it('maps a fact to the steps whose files overlap its anchor files of every role', () => {
    const doc = docOf('117');
    const fact = (id: string) => doc.facts.find((f) => f.id === id) ?? null;
    expect(touchedSteps(FLOW, fact('drag.chips-inert'))).toEqual(new Set([CONSEQUENCE]));
    expect(touchedSteps(FLOW, fact('drag.scrolls'))).toEqual(new Set([ACTION]));
    expect(touchedSteps(FLOW, fact('mount.once'))).toEqual(new Set([ACTION, SUBJECT]));
    expect(touchedSteps(FLOW, null)).toBeNull();
    expect(touchedSteps(null, fact('mount.once'))).toBeNull();
  });

  it('dims nothing while no fact is selected or hovered', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    expect(lit(root)).toEqual([]);
    expect(dimmed(root)).toEqual([]);
    expect(flowHost(root).querySelector('.lt-flow-touching')).toBeNull();
  });

  it('lights the steps of a clicked fact and dims every other step, and clicking it again clears them', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    click(root, '[data-fact="drag.chips-inert"] .lt-ledger-now');
    expect(lit(root)).toEqual([CONSEQUENCE]);
    expect(dimmed(root)).toEqual(['0:steps:0', ACTION, SUBJECT, '0:below:0']);
    expect(flowHost(root).querySelector('.lt-flow-view')?.classList.contains('lt-flow-touching')).toBe(true);
    click(root, '[data-fact="drag.chips-inert"] .lt-ledger-now');
    expect(lit(root)).toEqual([]);
    expect(dimmed(root)).toEqual([]);
  });

  it('follows the Diff button and the Code button', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    click(root, '[data-ledger-diff="mount.once"]');
    expect(lit(root)).toEqual([ACTION, SUBJECT]);
    click(root, '[data-ledger-code="drag.chips-inert"]');
    expect(lit(root)).toEqual([CONSEQUENCE]);
  });

  it('follows the Right arrow through the facts the filters leave', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    click(root, '[data-ledger-filter="notest"]');
    const expected: Record<string, (string | undefined)[]> = {
      'drag.chips-inert': [CONSEQUENCE],
      'drag.left-button-only': [ACTION],
      'drag.window-listeners': [ACTION],
      'mount.once': [ACTION, SUBJECT],
    };
    const seen: string[] = [];
    for (let step = 0; step < Object.keys(expected).length; step++) {
      press('ArrowRight');
      const id = root.querySelector('.lt-ledger-fact.is-selected')?.getAttribute('data-fact') ?? '';
      seen.push(id);
      expect(lit(root)).toEqual(expected[id]);
    }
    expect(seen.sort()).toEqual(Object.keys(expected).sort());
  });

  it('lights the hovered fact over the selected one and goes back to the selected one when the pointer leaves', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    hover(root, 'mount.once');
    expect(lit(root)).toEqual([ACTION, SUBJECT]);
    unhover(root);
    expect(lit(root)).toEqual([]);
    expect(dimmed(root)).toEqual([]);
    click(root, '[data-fact="drag.scrolls"] .lt-ledger-now');
    hover(root, 'drag.chips-inert');
    expect(lit(root)).toEqual([CONSEQUENCE]);
    unhover(root);
    expect(lit(root)).toEqual([ACTION]);
  });

  it('dims every step for a fact that shares no file with the Flow', async () => {
    const root = await openLedger([{ title: 'Elsewhere', steps: [{ kind: 'action', text: 'touches one file', files: ['src/other.ts'] }], below: [] }]);
    click(root, '[data-beside-flow]');
    hover(root, 'drag.scrolls');
    expect(lit(root)).toEqual([]);
    expect(dimmed(root)).toEqual(['0:steps:0']);
  });

  it('lights nothing for a selected fact the filters hide, and lights it again when they let it back', async () => {
    const root = await openLedger();
    click(root, '[data-beside-flow]');
    click(root, '[data-fact="drag.scrolls"] .lt-ledger-now');
    click(root, '[data-ledger-filter="agent"]');
    expect(lit(root)).toEqual([]);
    click(root, '[data-ledger-clear]');
    expect(lit(root)).toEqual([ACTION]);
  });
});

describe('an open Ledger whose facts go', () => {
  it('leaves the screen when a new revision of the comparison has none', async () => {
    const id = compareId('main', 'feat/x');
    const mapAt = (revision: string) => mapOf({ nodes: [node('src/a.ts', 'service')], prs: [pr(id, { source: 'local', revision, url: '', files: FILES })] });
    let answer: LedgerRead = present('117');
    const root = document.createElement('div');
    document.body.appendChild(root);
    const view = mountLanternView(root, mapAt('one'), { pr: id, project: '/demo', readPrFacts: async () => answer, readPrDiff: diffOf, readPrFile: fileOf });
    views.push(view);
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    click(root, '[data-view="ledger"]');
    expect(ledgerHost(root).hidden).toBe(false);
    answer = { present: false };
    view.update(mapAt('two'));
    await vi.waitFor(() => expect(ledgerHost(root).hidden).toBe(true));
    expect(main(root).classList.contains('lt-ledger-on')).toBe(false);
    expect(root.querySelector('.lt-grid')?.classList.contains('lt-ledger-only')).toBe(false);
    expect(root.querySelector('[data-view="ledger"]')).toBeNull();
  });
});
