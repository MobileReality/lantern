// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { compareId } from '../src/shared/local-review';
import { createCommentTools } from '../src/renderer/lib/comments/tools';
import { formatFixRequests } from '../src/renderer/lib/fixrequests/format';
import { flowBar, flowHtml, flowSegment } from '../src/renderer/lib/lanternflow';
import { createLedgerHost, ledgerSegment } from '../src/renderer/lib/lanternledgerhost';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import { besideFlowHtml, prMarkingHtml } from '../src/renderer/lib/lanterntoolbar';
import { createCrucialView } from '../src/renderer/lib/lanterncrucial';
import { createGuidePane } from '../src/renderer/lib/lanternguideview';
import { prSummaryHtml } from '../src/renderer/lib/lanternmacroside';
import { prPanelHtml } from '../src/renderer/lib/lanternprpanel';
import { pr } from './helpers/lantern-map';

const ID = compareId('main', 'feat/limit');
const DOC: LedgerDoc = {
  id: '', title: '', url: '', branch: 'feat/limit', base: 'main', head: 'a'.repeat(40), purpose: 'The limit is five.',
  facts: [{ id: 'a.cap', change: '+', block: 'rules', reason: 'domain', decided: 'ticket', decidedGuess: false, scope: 'app', partial: false, say: 'At most five.', was: '', why: 'Asked.', gap: '', anchors: [{ role: 'code', path: 'src/a.ts', symbol: null }] }],
};
const READ: LedgerRead = { present: true, ok: true, doc: DOC };
const local = (revision: string) => pr(ID, { source: 'local', revision, branch: 'feat/limit', title: 'main → feat/limit', url: '' });

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('the Ledger tab of a local comparison', () => {
  it('appears once the revision of the comparison changes, and goes when the facts do', async () => {
    let answer: LedgerRead = { present: false };
    const read = vi.fn(async () => answer);
    const onChange = vi.fn();
    const host = createLedgerHost({ read, onChange });
    host.request(local('one'));
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    host.request(local('one'));
    expect(read).toHaveBeenCalledTimes(1);
    answer = READ;
    host.request(local('two'));
    await vi.waitFor(() => expect(host.available(local('two'))).toBe(true));
    answer = { present: false };
    host.request(local('three'));
    await vi.waitFor(() => expect(host.available(local('three'))).toBe(false));
    host.dispose();
  });

  it('keeps the latest answer when an older read returns late', async () => {
    const settle: ((value: LedgerRead) => void)[] = [];
    const host = createLedgerHost({ read: () => new Promise<LedgerRead>((resolve) => settle.push(resolve)), onChange: vi.fn() });
    host.request(local('one'));
    host.request(local('two'));
    await vi.waitFor(() => expect(settle).toHaveLength(2));
    settle[1](READ);
    settle[0]({ present: false });
    await vi.waitFor(() => expect(host.available(local('two'))).toBe(true));
    host.dispose();
  });

  it('still reads a numbered pull request once, whatever its revision', async () => {
    const read = vi.fn(async () => READ);
    const host = createLedgerHost({ read, onChange: vi.fn() });
    host.request(pr('7', { revision: 'one' }));
    host.request(pr('7', { revision: 'two' }));
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    host.dispose();
  });

  it('does not call the comparison a pull request', () => {
    expect(ledgerSegment({ on: false, local: true }).tip).toBe('The behaviour this branch changes, fact by fact');
    expect(ledgerSegment({ on: false }).tip).toBe('The behaviour this pull request changes, fact by fact');
    expect(besideFlowHtml(false, true)).not.toContain('pull request');
    expect(besideFlowHtml(false)).toContain('pull request');
    expect(prMarkingHtml(ID, false)).toContain('Comparison main → feat/limit');
    expect(prMarkingHtml(ID, false)).not.toContain('local:cmp');
    expect(prMarkingHtml('7', false)).toContain('aria-label="Pull request #7"');
    expect(flowHtml({ ...local('one'), flow: [{ title: 'A story', steps: [], below: [] }] }, 'u')).not.toContain('local:cmp');
    expect(formatFixRequests({ id: ID, title: 'main → feat/limit', branch: 'feat/limit' }, []).split('\n')[0]).toBe('Review comments for main → feat/limit (feat/limit)');
  });

  it('words the comment list for what is open', () => {
    const tools = createCommentTools({ onCopy: vi.fn(), onChoice: vi.fn(), onOpen: vi.fn() });
    const words = () => [tools.el.querySelector<HTMLElement>('[data-cm-tool="list"]')?.dataset.tip, tools.el.querySelector('.lt-cm-pop')?.getAttribute('aria-label')];
    tools.word(true);
    expect(words()).toEqual(['All comments in this comparison', 'Comments in this comparison']);
    tools.word(false);
    expect(words()).toEqual(['All comments in this pull request', 'Comments in this pull request']);
    tools.dispose();
  });

  it('words the marking switch and the Flow tab for a comparison', () => {
    expect(prMarkingHtml(ID, false)).not.toContain('pull request');
    expect(prMarkingHtml(ID, true)).not.toContain('pull request');
    expect(prMarkingHtml('7', true)).toContain('what the pull request touches');
    const empty = flowBar(local('one'), false);
    expect(empty?.reason).toBe('No flow recorded for this comparison.');
    const full = flowBar({ ...local('one'), flow: [{ title: 'A story', steps: [], below: [] }] }, false);
    expect(flowSegment(full!, 'u').tip).toBe('What this comparison changes for people, as blocks');
    expect(flowBar(pr('7'), false)?.reason).toBe('No flow recorded for this pull request.');
  });

  it('words the Macro overview and the pull request panel for a comparison', () => {
    const view = { pr: local('one'), impact: { other: { unmapped: [], tests: [], unplaced: [], foundation: [] }, changed: 0, edges: new Set() }, marks: { blocks: new Map(), systems: new Set() } };
    const overview = prSummaryHtml({ view } as unknown as Parameters<typeof prSummaryHtml>[0], { systems: [], level: 'flat' } as unknown as Parameters<typeof prSummaryHtml>[1]);
    expect(overview).toContain('<h2>Comparison main → feat/limit</h2>');
    expect(overview).not.toContain('Pull request');
    const panel = prPanelHtml({ pr: local('one'), byPath: new Map(), selected: null, canOpenCode: false, activeFilters: 1 });
    expect(panel).not.toContain('pull request');
    expect(panel).toContain('the comparison overview');
  });

  it('names the guide pane and the joins-up diagram after the comparison', () => {
    const pane = createGuidePane({ onFile: vi.fn(), onStep: vi.fn() } as unknown as Parameters<typeof createGuidePane>[0]);
    const guide = { summary: 'S', risk: { level: 'low', why: 'w' }, steps: [{ title: 't', why: 'w', careful: false, hunks: [] }] };
    pane.show({ ...local('one'), guide } as unknown as Parameters<typeof pane.show>[0], { stops: [], at: -1 } as unknown as Parameters<typeof pane.show>[1]);
    expect(pane.el.getAttribute('aria-label')).toBe('Guide of comparison main → feat/limit');
    pane.dispose();
    const crucial = createCrucialView({ entry: { path: 'src/a.ts', why: 'w' }, diagram: { nodes: [], edges: [] } } as unknown as Parameters<typeof createCrucialView>[0], { pr: ID, readDiff: async () => ({ ok: true, diff: '', truncated: false, binary: false }), jump: vi.fn() });
    expect(crucial.el.querySelector('.lt-crucial-head')?.getAttribute('aria-label')).toBe('Where this comparison joins up: a.ts');
  });

  it('heads the ledger with the two sides, not with an internal id', () => {
    const view = createLedgerView({ pr: ID, readDiff: async () => ({ ok: true, diff: '', truncated: false, binary: false }), readFile: async () => ({ ok: true, text: '', truncated: false, binary: false, version: 'branch' }) });
    document.body.append(view.el);
    view.show(READ);
    expect(view.el.querySelector('.lt-ledger-number')?.textContent).toBe('main → feat/limit');
    expect(view.el.querySelector('.lt-ledger-title')?.textContent).toBe('main → feat/limit');
    expect(view.el.textContent).not.toContain('local:cmp');
    expect(view.el.querySelector<HTMLElement>('[data-cm-tool="list"]')?.dataset.tip).toBe('All comments in this comparison');
    expect(view.el.querySelector('.lt-cm-pop')?.getAttribute('aria-label')).toBe('Comments in this comparison');
    view.dispose();
  });
});
