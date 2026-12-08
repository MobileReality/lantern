// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { PrFileDiff } from '../src/main/lantern-prdiff';
import type { PrFile } from '../src/main/lantern-prfile';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { storageKey } from '../src/renderer/lib/fixrequests/store';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';
import { mountLanternView } from '../src/renderer/lib/lanternview';
import { mapOf, node, pr } from './helpers/lantern-map';

const PROJECT = '/demo';
const DRAG = 'src/renderer/lib/dragscroll.ts';
const DRAG_DIFF = ['@@ -1,5 +1,7 @@', ' export function mountDragScroll(host) {', '   let startX = 0;', '-  scrollBy(1);', '+  function move(ev) {', '+    strip.scrollLeft = startLeft - (ev.clientX - startX);', '+  }', ' }', ' export const DRAG_THRESHOLD = 4;'].join('\n');
const DRAG_TEXT = ['export function mountDragScroll(host) {', '  let startX = 0;', '  function move(ev) {', '    strip.scrollLeft = startLeft - (ev.clientX - startX);', '  }', '}', 'export const DRAG_THRESHOLD = 4;'].join('\n');
const doc = docOf();
const FACT = 'drag.scrolls';
const SAY = (doc.facts.find((fact) => fact.id === FACT) as { say: string }).say;
const mounted: LedgerView[] = [];
const views: ReturnType<typeof mountLanternView>[] = [];
const copied: string[] = [];

function docOf(): LedgerDoc {
  const res = parseFacts(fs.readFileSync(path.join(__dirname, 'fixtures', '117.facts'), 'utf8'));
  if (!res.doc) throw new Error(res.error);
  return res.doc;
}

const read: LedgerRead = { present: true, ok: true, doc };
const diffOf = async (_pr: string, file: string): Promise<PrFileDiff> => ({ ok: true, diff: file === DRAG ? DRAG_DIFF : '', truncated: false, binary: false });
const fileOf = async (): Promise<PrFile> => ({ ok: true, text: DRAG_TEXT, truncated: false, binary: false, version: 'branch' });

function mount() {
  const view = createLedgerView({ pr: '117', project: PROJECT, readDiff: diffOf, readFile: fileOf, copy: async (text) => void copied.push(text) });
  mounted.push(view);
  document.body.append(view.el);
  Object.defineProperty(view.el.querySelector('.lt-ledger-drawer'), 'clientWidth', { value: 900, configurable: true });
  view.show(read, { state: 'Open', stateClass: 'open', title: 'Scroll the PR chip strip', branch: 'feat/pr-strip-drag-scroll' });
  return view;
}

const click = (root: ParentNode, selector: string) => (root.querySelector(selector) as HTMLElement).click();
const stored = (): Array<Record<string, unknown>> => JSON.parse(localStorage.getItem(storageKey(PROJECT, '117')) ?? '[]');
const box = (root: ParentNode) => root.querySelector('.lt-cm-box:not([hidden])') as HTMLFormElement | null;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const cards = (root: ParentNode) => [...root.querySelectorAll('.lt-cm-card')].map((card) => `${card.querySelector('.lt-cm-where')?.textContent}: ${card.querySelector('.lt-cm-card-text')?.textContent}`);

function save(root: ParentNode, comment: string) {
  const input = (box(root) as HTMLFormElement).querySelector('textarea') as HTMLTextAreaElement;
  input.value = comment;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
}

async function copyAll(root: ParentNode) {
  click(root, '[data-cm-tool="copy"]');
  await vi.waitFor(() => expect(copied.length).toBeGreaterThan(0));
  return copied[copied.length - 1];
}

function lineOfAdd(add: Element) {
  return Number((add.parentElement as HTMLElement).textContent);
}

async function openDiff(view: LedgerView) {
  click(view.el, `[data-ledger-diff="${FACT}"]`);
  await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-diff .lt-cm-add')).not.toBeNull());
}

async function openCode(view: LedgerView) {
  click(view.el, `[data-ledger-code="${FACT}"]`);
  await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-code .lt-cm-add')).not.toBeNull());
}

beforeEach(() => {
  localStorage.clear();
  copied.length = 0;
});

afterEach(() => {
  mounted.splice(0).forEach((view) => { view.dispose(); });
  views.splice(0).forEach((view) => { view.dispose(); });
  document.body.replaceChildren();
});

describe('comments in the Ledger', () => {
  it('comments on a whole group in the block grouping and says which group it is', () => {
    const view = mount();

    click(view.el, '[data-group="rules"] .lt-ledger-comment-btn');
    expect(box(view.el)?.getAttribute('aria-label')).toBe('Comment on group Rules');
    save(view.el, 'Rules need an owner.');

    expect(cards(view.el.querySelector('[data-group="rules"]') as HTMLElement)).toEqual(['Group Rules: Rules need an owner.']);
    expect(box(view.el)).toBeNull();
    expect(stored()).toMatchObject([{ path: 'Ledger', comment: 'Rules need an owner.', place: { kind: 'group', grouping: 'block', group: 'rules', label: 'Rules' } }]);
  });

  it('comments on a whole group in the where grouping too', () => {
    const view = mount();
    click(view.el, '[data-ledger-group="where"]');

    click(view.el, '[data-group="app"] .lt-ledger-comment-btn');
    save(view.el, 'The app group is too big.');

    expect(cards(view.el.querySelector('[data-group="app"]') as HTMLElement)).toEqual(['Group App: The app group is too big.']);
    expect(stored()).toMatchObject([{ place: { kind: 'group', grouping: 'where', group: 'app', label: 'App' } }]);
    click(view.el, '[data-ledger-group="block"]');
    expect(view.el.querySelectorAll('.lt-cm-card')).toHaveLength(0);
    expect(stored()).toHaveLength(1);
  });

  it('comments on a single fact, which is named by its id and its say text', () => {
    const view = mount();

    click(view.el, `[data-fact="${FACT}"] .lt-ledger-comment-btn`);
    expect(box(view.el)?.getAttribute('aria-label')).toBe(`Comment on fact ${FACT}`);
    save(view.el, 'Is this the right unit?');

    expect(cards(view.el.querySelector(`[data-fact="${FACT}"]`) as HTMLElement)).toEqual([`Fact ${FACT}: Is this the right unit?`]);
    expect(stored()).toMatchObject([{ path: 'Ledger', place: { kind: 'fact', fact: FACT, say: SAY } }]);
  });

  it('comments on lines of the inline diff of a fact with the file path and the line range', async () => {
    const view = mount();
    await openDiff(view);
    const add = view.el.querySelector('.lt-ledger-diff .lt-cm-add') as HTMLElement;
    const line = lineOfAdd(add);

    add.click();
    expect(box(view.el)?.getAttribute('aria-label')).toBe(`Comment on the diff, line ${line}`);
    save(view.el, 'Why this line?');

    const item = stored()[0];
    expect(item).toMatchObject({ path: DRAG, start: line, end: line, comment: 'Why this line?', place: { kind: 'diff', fact: FACT, say: SAY } });
    expect(String(item.code).length).toBeGreaterThan(0);
    expect(cards(view.el.querySelector('.lt-ledger-diff') as HTMLElement)).toEqual([`Diff · Line ${line}: Why this line?`]);
    expect(view.el.querySelectorAll('.lt-ledger-diff .lt-cm-mark')).toHaveLength(1);
  });

  it('comments on lines of a wide side-by-side diff and puts the card under the pair, not inside a column', async () => {
    const view = mount();
    Object.defineProperty(view.el, 'clientWidth', { value: 1200, configurable: true });
    click(view.el, `[data-ledger-diff="${FACT}"]`);
    await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-sbs .lt-cm-add')).not.toBeNull());
    const add = view.el.querySelector('.lt-ledger-sbs .lt-cm-add') as HTMLElement;
    const line = lineOfAdd(add);

    add.click();
    save(view.el, 'Side by side.');

    expect(stored()[0]).toMatchObject({ path: DRAG, start: line, end: line, place: { kind: 'diff', fact: FACT } });
    const card = view.el.querySelector('.lt-ledger-sbs > .lt-cm-card') as HTMLElement;
    expect(card.previousElementSibling?.className).toBe('lt-ledger-pair');
  });

  it('comments on lines in the Code drawer with the file path and the line range', async () => {
    const view = mount();
    await openCode(view);
    const add = view.el.querySelector('.lt-ledger-code .lt-cm-add') as HTMLElement;
    const line = lineOfAdd(add);

    add.click();
    expect(box(view.el)?.getAttribute('aria-label')).toBe(`Comment on the code, line ${line}`);
    save(view.el, 'Name this better.');

    expect(stored()[0]).toMatchObject({ path: DRAG, start: line, end: line, comment: 'Name this better.', place: { kind: 'drawer', fact: FACT, say: SAY } });
    expect(cards(view.el.querySelector('.lt-ledger-code') as HTMLElement)).toEqual([`Code · Line ${line}: Name this better.`]);
  });

  it('keeps a drawer comment when the drawer is opened again, and removes a comment like a review comment', async () => {
    const view = mount();
    await openCode(view);
    (view.el.querySelector('.lt-ledger-code .lt-cm-add') as HTMLElement).click();
    save(view.el, 'Keep me.');
    click(view.el, '[data-ledger-close]');
    await openCode(view);
    await vi.waitFor(() => expect(view.el.querySelectorAll('.lt-ledger-code .lt-cm-card')).toHaveLength(1));

    click(view.el, '.lt-ledger-code .lt-cm-card-delete');

    expect(view.el.querySelectorAll('.lt-cm-card')).toHaveLength(0);
    expect(stored()).toEqual([]);
  });

  it('lists every Ledger comment in the shared list and gives the count', async () => {
    const view = mount();
    click(view.el, '[data-group="rules"] .lt-ledger-comment-btn');
    save(view.el, 'group note');
    click(view.el, `[data-fact="${FACT}"] .lt-ledger-comment-btn`);
    save(view.el, 'fact note');
    await openDiff(view);
    (view.el.querySelector('.lt-ledger-diff .lt-cm-add') as HTMLElement).click();
    save(view.el, 'diff note');
    await openCode(view);
    (view.el.querySelector('.lt-ledger-code .lt-cm-add') as HTMLElement).click();
    save(view.el, 'code note');

    expect(view.el.querySelector('.lt-ledger-comments .lt-cm-count')?.textContent).toBe('4');
    click(view.el, '.lt-ledger-comments [data-cm-tool="list"]');
    const rows = [...view.el.querySelectorAll('.lt-cm-pop-item')].map((item) => `${item.querySelector('.lt-cm-pop-where')?.textContent} | ${item.querySelector('.lt-cm-pop-text')?.textContent}`);
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.startsWith('Group Rules |') || row.startsWith(`Fact ${FACT} |`))).toHaveLength(2);
    expect(rows.some((row) => /^Diff · Line \d+ \| diff note$/.test(row))).toBe(true);
    expect(rows.some((row) => /^Code · Line \d+ \| code note$/.test(row))).toBe(true);
    expect([...view.el.querySelectorAll('.lt-cm-pop-path')].map((each) => each.textContent).sort()).toEqual(['Ledger', DRAG]);
  });

  it('copies the Ledger comments in the review format with the place of each one', async () => {
    const view = mount();
    click(view.el, '[data-group="rules"] .lt-ledger-comment-btn');
    save(view.el, 'group note');
    click(view.el, `[data-fact="${FACT}"] .lt-ledger-comment-btn`);
    save(view.el, 'fact note');
    await openDiff(view);
    const add = view.el.querySelector('.lt-ledger-diff .lt-cm-add') as HTMLElement;
    const line = lineOfAdd(add);
    add.click();
    save(view.el, 'diff note');

    const text = await copyAll(view.el);

    expect(text.split('\n\n')[0]).toBe('Review comments for PR #117: Scroll the PR chip strip (feat/pr-strip-drag-scroll)\nWork within this pull request only: stay on its branch and inside the code it changes.');
    const blocks = text.split('\n\n').slice(1);
    expect(blocks).toContain(`${DRAG}:${line}-${line}\n\`\`\`\n${String(stored().find((item) => item.start)?.code)}\n\`\`\`\nPlace: Ledger diff of fact ${FACT}: ${SAY}\nComment: diff note\nIntent: Fix. Change the code to address this comment.`);
    expect(blocks).toContain('Ledger group Rules (block grouping, id rules)\nComment: group note\nIntent: Fix. Change the code to address this comment.');
    expect(blocks).toContain(`Ledger fact ${FACT}: ${SAY}\nComment: fact note\nIntent: Fix. Change the code to address this comment.`);
    expect(blocks).toHaveLength(3);
  });

  it('copies a drawer comment with its path, range and place', async () => {
    const view = mount();
    await openCode(view);
    const add = view.el.querySelector('.lt-ledger-code .lt-cm-add') as HTMLElement;
    const line = lineOfAdd(add);
    add.click();
    save(view.el, 'code note');

    const text = await copyAll(view.el);

    expect(text).toContain(`${DRAG}:${line}-${line}\n\`\`\``);
    expect(text).toContain(`Place: Ledger code drawer of fact ${FACT}: ${SAY}\nComment: code note`);
  });

  it('keeps the Escape key for the comment box while the drawer is open', async () => {
    const view = mount();
    await openCode(view);
    (view.el.querySelector('.lt-ledger-code .lt-cm-add') as HTMLElement).click();

    (box(view.el)?.querySelector('textarea') as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(box(view.el)).toBeNull();
    expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(false);
  });

  it('opens the comment from the list: the group is shown in its grouping and flashed', async () => {
    const view = mount();
    click(view.el, '[data-ledger-group="where"]');
    click(view.el, '[data-group="app"] .lt-ledger-comment-btn');
    save(view.el, 'where note');
    click(view.el, '[data-ledger-group="block"]');
    click(view.el, '.lt-ledger-comments [data-cm-tool="list"]');

    click(view.el, '.lt-cm-pop-item');

    expect(view.el.querySelector('[data-ledger-group="where"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(view.el.querySelector('.lt-cm-card.lt-cm-flash')?.textContent).toContain('where note');
  });
});

describe('Ledger comments in the review of the pull request', () => {
  const NODES = [node('src/a.ts', 'service')];

  function open() {
    const root = document.createElement('div');
    document.body.appendChild(root);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (text: string) => void copied.push(text)) } });
    const view = mountLanternView(root, mapOf({ nodes: NODES, prs: [pr('117', { title: 'Scroll the PR chip strip', branch: 'feat/pr-strip-drag-scroll', files: [{ path: 'src/a.ts', kind: 'modified', mapped: true }] })] }), {
      pr: '117',
      project: PROJECT,
      readPrFacts: async () => read,
      readPrDiff: async () => ({ ok: true, diff: '@@ -1,2 +1,3 @@\n a\n+b\n c', truncated: false, binary: false }),
      readPrFile: fileOf,
      readFile: async () => ({ exists: true, text: 'a\nb\nc', truncated: 0 }),
    });
    views.push(view);
    return root;
  }

  it('shows them in the list and the Copy of the review pane, beside the review comments', async () => {
    const root = open();
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    click(root, '[data-view="ledger"]');
    click(root, '[data-group="rules"] .lt-ledger-comment-btn');
    save(root, 'group note');
    click(root, `[data-fact="${FACT}"] .lt-ledger-comment-btn`);
    save(root, 'fact note');
    click(root, '[data-view="files"]');
    click(root, '[data-pr-go="src/a.ts"]');
    await flush();
    await flush();

    const tools = root.querySelector('.lt-review .lt-cm-tools') as HTMLElement;
    expect(tools.querySelector('.lt-cm-count')?.textContent).toBe('2');
    click(tools, '[data-cm-tool="list"]');
    expect([...tools.querySelectorAll('.lt-cm-pop-where')].map((each) => each.textContent).sort()).toEqual([`Fact ${FACT}`, 'Group Rules']);
    click(tools, '[data-cm-tool="copy"]');
    await vi.waitFor(() => expect(copied.length).toBe(1));
    expect(copied[0]).toContain('Ledger group Rules (block grouping, id rules)\nComment: group note');
    expect(copied[0]).toContain(`Ledger fact ${FACT}: ${SAY}\nComment: fact note`);
  });
});
