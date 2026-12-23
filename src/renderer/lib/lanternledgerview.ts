import type { LedgerDoc, LedgerFact, LedgerRead } from '../../shared/lantern-facts';
import { TEST_ROLE } from '../../shared/lantern-facts';
import VERIFY_DONE_ICON from '@renderer/assets/icons/verify-done.svg';
import VERIFY_OPEN_ICON from '@renderer/assets/icons/verify-open.svg';
import { prRef } from '../../shared/local-review';
import { createLedgerComments } from './comments/ledger';
import type { FixItem, SlotPlace } from './fixrequests/model';
import type { FixStores } from './fixrequests/store';
import { createLedgerDrawer } from './lanternledgercode';
import { decisionListBlock } from './lanterndecisionlist';
import type { DecisionListItem } from './lanterndecisionlist';
import { deltaEl } from './lanternledgerdelta';
import { createLedgerSource, factDiff } from './lanternledgerdiff';
import type { FactDiff, LedgerReaders, LedgerRow, LedgerSegment } from './lanternledgerdiff';
import { segmentEl } from './lanternledgerlines';
import { colourLines } from './lanternledgercolour';
import { afterMotion } from './lanternledgermotion';
import { motionOn } from './lanternmove';
import { BLOCK_LABEL, CHANGE_LABEL, DECIDER_LABEL, FILTER_HINT, FILTER_KEYS, FILTER_LABEL, GROUPING_LABEL, REASON_HINT, REASON_LABEL, countsOf, groupsOf, hasTest, matches } from './lanternledgermodel';
import type { FactGroup, FilterKey, Grouping } from './lanternledgermodel';
import { openLinkHtml } from './lanternprpanel';
import { runFileStep } from './lanternreview';
import { isSelectingWithin } from './textselection';
import { browserVerifyStore } from './lanternledgerstore';
import type { VerifyStore } from './lanternledgerstore';
import { el } from './util';

interface LedgerViewOptions extends LedgerReaders {
  pr: string;
  project?: string;
  store?: VerifyStore;
  stores?: FixStores;
  language?: () => string;
  copy?: (text: string) => Promise<void>;
  order?: () => readonly string[];
  openDecision?(key: string, from: HTMLElement): void;
  onFact?(fact: LedgerFact | null): void;
}

interface LedgerIdentity {
  state: string;
  stateClass: string;
  title: string;
  branch?: string;
  url?: string;
  decisions?: DecisionListItem[];
}

interface LedgerView {
  el: HTMLElement;
  show(read: LedgerRead, identity?: LedgerIdentity): void;
  current(): LedgerFact | null;
  dispose(): void;
}

const GROUPING_KEY = 'lantern.ledger.grouping';
const DIFF_SHOWN_ROWS = 30;
const EXPAND_LABEL = { open: 'Expand all diffs', shut: 'Collapse all diffs' } as const;
const GROUPINGS: readonly Grouping[] = ['block', 'where'];

function button(cls: string, text: string, data: Record<string, string> = {}) {
  const node = el('button', cls, text);
  node.type = 'button';
  for (const [key, value] of Object.entries(data)) node.dataset[key] = value;
  return node;
}

function chip(cls: string, text: string, tip: string) {
  const node = el('span', `lt-ledger-chip ${cls}`, text);
  if (tip) node.dataset.tip = tip;
  return node;
}

function savedGrouping(): Grouping {
  try {
    return localStorage.getItem(GROUPING_KEY) === 'where' ? 'where' : 'block';
  } catch {
    return 'block';
  }
}

function saveGrouping(grouping: Grouping) {
  try {
    localStorage.setItem(GROUPING_KEY, grouping);
  } catch {}
}

function metaChips(fact: LedgerFact, grouping: Grouping) {
  const chips = [chip(`is-reason is-${fact.reason}`, REASON_LABEL[fact.reason], REASON_HINT[fact.reason])];
  const who = DECIDER_LABEL[fact.decided];
  if (fact.decided === 'agent') chips.push(chip(`is-agent${fact.decidedGuess ? ' is-guess' : ''}`, `Decided by ${who.toLowerCase()}${fact.decidedGuess ? '?' : ''}`, fact.decidedGuess ? 'The record only guesses that the agent decided this' : 'The agent decided this, the ticket did not ask for it'));
  else chips.push(chip(`is-decider${fact.decidedGuess ? ' is-guess' : ''}`, `Decided by ${who.toLowerCase()}${fact.decidedGuess ? '?' : ''}`, fact.decidedGuess ? 'The record only guesses this' : ''));
  if (fact.partial) chips.push(chip('is-partial', 'Partly evidenced', fact.gap));
  const tests = fact.anchors.filter((a) => a.role === TEST_ROLE).length;
  chips.push(hasTest(fact) ? chip('is-test', `Test${tests > 1 ? ` · ${tests}` : ''}`, 'Tests anchored to this fact') : chip('is-notest', 'No test', 'No test is anchored to this fact'));
  chips.push(chip('is-scope', grouping === 'block' ? fact.scope : BLOCK_LABEL[fact.block], ''));
  return chips;
}

function wrapDiff(box: HTMLElement, entering: boolean) {
  const wrap = el('div', `lt-ledger-diff-wrap${entering ? ' is-entering is-clipped' : ''}`);
  wrap.append(box);
  if (entering) afterMotion(wrap, () => wrap.classList.remove('is-clipped'));
  return wrap;
}

function diffEl(diff: FactDiff, expanded: boolean, onPart: (part: HTMLElement, segment: LedgerSegment) => void) {
  const box = el('div', 'lt-ledger-diff');
  let shown = 0;
  let hidden = 0;
  for (const segment of diff.segments) {
    const rows: (LedgerRow | null)[] = [];
    for (const row of segment.rows) {
      if (row && !expanded && shown >= DIFF_SHOWN_ROWS) {
        hidden++;
        continue;
      }
      if (row) shown++;
      rows.push(row);
    }
    const part = segmentEl(segment, rows);
    box.append(part);
    void colourLines(part, segment.file);
    onPart(part, segment);
  }
  for (const note of diff.notes) box.append(el('p', 'lt-ledger-note', note));
  if (hidden) box.append(button('lt-ledger-more', `Show ${hidden} more lines`, { ledgerMore: '' }));
  if (!diff.segments.length && !diff.notes.length) box.append(el('p', 'lt-ledger-note', 'This fact has no code in the diff.'));
  return box;
}

function createLedgerView(opts: LedgerViewOptions): LedgerView {
  const root = el('section', 'lt-ledger');
  root.setAttribute('aria-label', 'Behaviour ledger');
  const page = el('div', 'lt-ledger-page');
  const source = createLedgerSource(opts.pr, opts);
  const store = opts.store ?? browserVerifyStore(opts.project, opts.pr);
  const comments = createLedgerComments({
    pr: opts.pr,
    project: opts.project,
    root,
    stores: opts.stores,
    language: opts.language,
    copy: opts.copy,
    info: () => ({ title: identity?.title || doc?.title || '', branch: identity?.branch || doc?.branch || '', order: opts.order?.() ?? [] }),
    onOpen: reveal,
  });
  const commentBar = el('div', 'lt-ledger-comments');
  commentBar.append(comments.tools);
  const drawer = createLedgerDrawer(source, { attach: comments.lines, release: comments.releaseDrawer });
  root.append(page, drawer.backdrop, drawer.el);
  let doc: LedgerDoc | null = null;
  let identity: LedgerIdentity | undefined;
  let grouping = savedGrouping();
  let verified = store.load();
  const active = new Set<FilterKey>();
  const diffs = new Map<string, FactDiff>();
  const open = new Set<string>();
  const expanded = new Set<string>();
  const entering = new Set<string>();
  let disposed = false;
  let selected: string | undefined;
  let hovered: string | undefined;
  let reported: string | null = null;

  function factEl(fact: LedgerFact) {
    const done = verified.has(fact.id);
    const row = el('li', `lt-ledger-fact${done ? ' is-verified' : ''}${fact.id === selected ? ' is-selected' : ''}`);
    row.dataset.fact = fact.id;
    const change = el('span', `lt-ledger-change is-${fact.change === '+' ? 'add' : fact.change === '~' ? 'mod' : 'del'}`, fact.change);
    change.dataset.tip = CHANGE_LABEL[fact.change];
    const meta = el('div', 'lt-ledger-meta');
    meta.append(...metaChips(fact, grouping));
    const place: SlotPlace = { kind: 'fact', fact: fact.id, say: fact.say };
    const main = el('div', 'lt-ledger-main');
    main.append(deltaEl(fact), meta, comments.slot(place));
    const diff = diffs.get(fact.id);
    if (open.has(fact.id) && diff) {
      const box = diffEl(diff, expanded.has(fact.id), (part, segment) => comments.lines(part, { kind: 'diff', fact: fact.id, say: fact.say }, segment.file));
      main.append(wrapDiff(box, entering.delete(fact.id) && motionOn()));
    } else if (open.has(fact.id)) main.append(el('p', 'lt-ledger-note', 'Reading the diff…'));
    const acts = el('div', 'lt-ledger-acts');
    const tick = button('lt-ledger-verify', '', { ledgerVerify: fact.id });
    tick.innerHTML = done ? VERIFY_DONE_ICON : VERIFY_OPEN_ICON;
    tick.dataset.icon = done ? 'done' : 'open';
    tick.setAttribute('aria-pressed', String(done));
    tick.setAttribute('aria-label', done ? 'Verified, mark as not verified' : 'Mark as verified');
    tick.dataset.tip = done ? 'Verified. Click to take it back.' : 'Mark this fact as verified by you';
    const diffButton = button('lt-ledger-diff-btn', 'Diff', { ledgerDiff: fact.id });
    diffButton.setAttribute('aria-expanded', String(open.has(fact.id)));
    diffButton.dataset.tip = 'The changes under this fact’s code anchors';
    const codeButton = button('lt-ledger-code-btn', `Code · ${fact.anchors.length}`, { ledgerCode: fact.id });
    codeButton.dataset.tip = 'Open the anchored code';
    const commentButton = button('lt-ledger-comment-btn', 'Comment', { ledgerComment: fact.id });
    commentButton.dataset.tip = 'Comment on this fact';
    comments.bind(commentButton, place);
    acts.append(tick, diffButton, codeButton, commentButton);
    row.append(change, main, acts);
    return row;
  }

  function groupEl(group: FactGroup, visible: readonly LedgerFact[]) {
    const section = el('section', 'lt-ledger-group');
    section.dataset.group = group.key;
    const head = el('h2', 'lt-ledger-group-head');
    const place: SlotPlace = { kind: 'group', grouping, group: group.key, label: group.label };
    const commentButton = button('lt-ledger-comment-btn', 'Comment', { ledgerComment: group.key });
    comments.bind(commentButton, place);
    head.append(el('span', 'lt-ledger-group-name', group.label), el('em', 'lt-ledger-group-count', String(visible.length)), commentButton);
    head.dataset.tip = group.hint;
    const list = el('ul', 'lt-ledger-facts');
    list.append(...visible.map(factEl));
    section.append(head, comments.slot(place), list);
    return section;
  }

  function decisionsEl() {
    return decisionListBlock(identity?.decisions, { pr: opts.pr, place: 'ledger', open: (key, from) => opts.openDecision?.(key, from) });
  }

  function summaryEl(current: LedgerDoc) {
    const counts = countsOf(current.facts, verified);
    const bar = el('div', 'lt-ledger-summary');
    bar.append(el('span', 'lt-ledger-total', `${current.facts.length} fact${current.facts.length === 1 ? '' : 's'}`));
    for (const key of FILTER_KEYS) {
      const filter = button(`lt-ledger-filter is-${key}`, '', { ledgerFilter: key });
      filter.append(el('b', 'lt-ledger-filter-n', String(counts[key])), document.createTextNode(` ${FILTER_LABEL[key]}`));
      filter.setAttribute('aria-pressed', String(active.has(key)));
      filter.dataset.tip = FILTER_HINT[key];
      bar.append(filter);
    }
    const clear = button('lt-ledger-clear', 'Clear filters', { ledgerClear: '' });
    clear.hidden = !active.size;
    const done = el('span', 'lt-ledger-verified', `${verified.size}/${current.facts.length} verified`);
    done.setAttribute('role', 'status');
    const group = el('div', 'lt-ledger-grouping');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Group the facts by');
    for (const each of GROUPINGS) {
      const toggle = button('lt-ledger-group-btn', GROUPING_LABEL[each], { ledgerGroup: each });
      toggle.setAttribute('aria-pressed', String(each === grouping));
      group.append(toggle);
    }
    const expand = el('div', 'lt-ledger-grouping lt-ledger-expand');
    const expandButton = button('lt-ledger-group-btn lt-ledger-expand-btn', '', { ledgerExpand: '' });
    expand.append(expandButton);
    bar.append(clear, done, group, expand);
    paintExpand(expandButton);
    return bar;
  }

  function allDiffsOpen() {
    const facts = visibleFacts();
    return facts.length > 0 && facts.every((f) => open.has(f.id));
  }

  function paintExpand(node = page.querySelector<HTMLButtonElement>('button[data-ledger-expand]')) {
    if (!node) return;
    const all = allDiffsOpen();
    node.textContent = all ? EXPAND_LABEL.shut : EXPAND_LABEL.open;
    node.disabled = !visibleFacts().length;
    node.dataset.tip = all ? 'Close the diff of every fact in the list' : 'Open the diff of every fact in the list';
  }

  function paint() {
    if (!doc) return;
    comments.beginPaint();
    const visible = doc.facts.filter((f) => matches(f, active, verified));
    const head = el('header', 'lt-ledger-head');
    const tag = el('p', 'lt-ledger-id');
    tag.append(el('b', 'lt-ledger-number', doc.id ? `#${doc.id}` : prRef(opts.pr)));
    if (identity?.state) tag.append(el('span', `pr-badge ${identity.stateClass}`, identity.state));
    tag.insertAdjacentHTML('beforeend', openLinkHtml({ url: identity?.url ?? '' }));
    head.append(tag, el('h1', 'lt-ledger-title', doc.title || identity?.title || prRef(opts.pr)));
    if (doc.purpose) head.append(el('p', 'lt-ledger-purpose', doc.purpose));
    const decisions = decisionsEl();
    if (decisions) head.append(decisions);
    page.replaceChildren(head, commentBar, summaryEl(doc));
    const groups = groupsOf(visible, grouping);
    if (!groups.length) page.append(el('p', 'lt-ledger-empty', 'No fact matches these filters.'));
    for (const group of groups) page.append(groupEl(group, group.facts));
    if (hovered && !rowOf(hovered)) hovered = undefined;
    report();
  }

  function repaint(focus?: string) {
    paint();
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }

  function rowOf(id: string) {
    return [...page.querySelectorAll<HTMLElement>('.lt-ledger-fact')].find((row) => row.dataset.fact === id);
  }

  function repaintFact(fact: LedgerFact, focus: string) {
    const row = rowOf(fact.id);
    if (!row) return;
    comments.releaseDiff(fact.id);
    row.replaceWith(factEl(fact));
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }

  function current() {
    const id = hovered ?? selected;
    return visibleFacts().find((f) => f.id === id) ?? null;
  }

  function report() {
    const fact = current();
    if ((fact?.id ?? null) === reported) return;
    reported = fact?.id ?? null;
    opts.onFact?.(fact);
  }

  function select(id: string | undefined, scroll = false) {
    selected = id;
    for (const row of page.querySelectorAll('.lt-ledger-fact.is-selected')) row.classList.remove('is-selected');
    const row = id ? rowOf(id) : undefined;
    row?.classList.add('is-selected');
    if (scroll) row?.scrollIntoView({ block: 'nearest' });
    report();
  }

  function pickRow(target: Element) {
    const row = target.closest<HTMLElement>('.lt-ledger-fact');
    const fact = factOf(row?.dataset.fact);
    if (!row || !fact || isSelectingWithin(row)) return;
    select(selected === fact.id ? undefined : fact.id);
  }

  function hover(id: string | undefined) {
    if (id === hovered) return;
    hovered = id;
    report();
  }

  function visibleFacts() {
    if (!doc) return [];
    return groupsOf(
      doc.facts.filter((f) => matches(f, active, verified)),
      grouping,
    ).flatMap((group) => group.facts);
  }

  function stepSelection(delta: number) {
    const facts = visibleFacts();
    const at = facts.findIndex((f) => f.id === selected);
    const next = facts[at < 0 ? 0 : Math.min(facts.length - 1, Math.max(0, at + delta))];
    if (!next) return;
    select(next.id, true);
    if (drawer.isOpen()) drawer.open(next);
  }

  async function showDiff(fact: LedgerFact, focus: string) {
    open.add(fact.id);
    entering.add(fact.id);
    repaintFact(fact, focus);
    paintExpand();
    if (diffs.has(fact.id)) return;
    diffs.set(fact.id, await factDiff(fact, source));
    if (!disposed && open.has(fact.id)) repaintKeepingFocus(fact, focus);
  }

  function focusStillHere(fact: LedgerFact) {
    const active = document.activeElement;
    return !active || active === document.body || !!rowOf(fact.id)?.contains(active);
  }

  function repaintKeepingFocus(fact: LedgerFact, focus: string) {
    repaintFact(fact, focusStillHere(fact) ? focus : '');
  }

  function hideDiff(fact: LedgerFact, focus: string) {
    open.delete(fact.id);
    entering.delete(fact.id);
    paintExpand();
    const wrap = rowOf(fact.id)?.querySelector<HTMLElement>('.lt-ledger-diff-wrap');
    if (!wrap || !motionOn()) return repaintFact(fact, focus);
    wrap.classList.add('is-closing');
    afterMotion(wrap, () => {
      if (!disposed && !open.has(fact.id)) repaintKeepingFocus(fact, focus);
    });
  }

  async function toggleDiff(fact: LedgerFact) {
    const diffButton = `[data-ledger-diff="${fact.id}"]`;
    select(fact.id);
    if (open.has(fact.id)) return hideDiff(fact, diffButton);
    await showDiff(fact, diffButton);
  }

  async function toggleAllDiffs() {
    const facts = visibleFacts();
    const focus = '[data-ledger-expand]';
    if (allDiffsOpen()) {
      for (const fact of facts) hideDiff(fact, focus);
      return;
    }
    await Promise.all(facts.filter((fact) => !open.has(fact.id)).map((fact) => showDiff(fact, focus)));
  }

  async function reveal(item: FixItem) {
    const { place } = item;
    if (!place) return;
    if (place.kind === 'group') {
      if (grouping !== place.grouping) {
        grouping = place.grouping;
        saveGrouping(grouping);
        paint();
      }
      return comments.reveal(item.id);
    }
    const fact = factOf(place.fact);
    if (!fact) return;
    if (!visibleFacts().some((each) => each.id === fact.id)) {
      active.clear();
      paint();
    }
    select(fact.id, true);
    if (place.kind === 'diff' && !open.has(fact.id)) await toggleDiff(fact);
    if (place.kind === 'drawer') drawer.open(fact, item.path);
    comments.reveal(item.id);
  }

  function toggleVerified(id: string) {
    if (!verified.delete(id)) verified.add(id);
    store.save(verified);
    repaint(`[data-ledger-verify="${id}"]`);
  }

  function factOf(id: string | undefined) {
    return doc?.facts.find((f) => f.id === id);
  }

  root.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    if (target.closest('.lt-ledger-comment-btn, .lt-cm-card, .lt-cm-box, .lt-cm-add')) return;
    const at = (attr: string) => target.closest<HTMLElement>(`button[${attr}]`);
    const filter = at('data-ledger-filter');
    if (filter) {
      const key = filter.dataset.ledgerFilter as FilterKey;
      if (!active.delete(key)) active.add(key);
      return repaint(`[data-ledger-filter="${key}"]`);
    }
    if (at('data-ledger-clear')) {
      active.clear();
      return repaint('[data-ledger-filter]');
    }
    const group = at('data-ledger-group');
    if (group) {
      grouping = group.dataset.ledgerGroup as Grouping;
      saveGrouping(grouping);
      return repaint(`[data-ledger-group="${grouping}"]`);
    }
    const tick = at('data-ledger-verify');
    if (tick?.dataset.ledgerVerify) return toggleVerified(tick.dataset.ledgerVerify);
    if (at('data-ledger-expand')) return void toggleAllDiffs();
    const diff = at('data-ledger-diff');
    const diffFact = factOf(diff?.dataset.ledgerDiff);
    if (diffFact) return void toggleDiff(diffFact);
    const more = target.closest<HTMLElement>('button[data-ledger-more]');
    const moreRow = more?.closest<HTMLElement>('[data-fact]');
    const moreFact = factOf(moreRow?.dataset.fact);
    if (moreFact) {
      expanded.add(moreFact.id);
      return repaintFact(moreFact, `[data-ledger-diff="${moreFact.id}"]`);
    }
    const code = factOf(at('data-ledger-code')?.dataset.ledgerCode);
    if (!code) return pickRow(target);
    select(code.id);
    drawer.open(code);
  });

  root.addEventListener('mouseover', (ev) => {
    hover((ev.target as Element).closest<HTMLElement>('.lt-ledger-fact')?.dataset.fact);
  });
  root.addEventListener('mouseleave', () => {
    hover(undefined);
  });

  function onKey(ev: KeyboardEvent) {
    if (!root.isConnected || root.closest('.hidden, [hidden], [inert]') || ev.defaultPrevented || document.querySelector('.modal:not(.hidden), .lt-overlay:not([hidden])')) return;
    if (ev.key === 'Escape' && drawer.isOpen() && !(ev.target as Element | null)?.closest?.('.lt-cm-box')) {
      ev.preventDefault();
      ev.stopPropagation();
      return drawer.close();
    }
    runFileStep(ev, stepSelection);
  }

  window.addEventListener('keydown', onKey, true);

  function show(read: LedgerRead, who?: LedgerIdentity) {
    identity = who;
    if (!read.present) {
      doc = null;
      page.replaceChildren();
      return report();
    }
    if (!read.ok) {
      doc = null;
      drawer.close();
      const error = el('p', 'lt-ledger-error', `The facts file cannot be read: ${read.error}`);
      error.setAttribute('role', 'alert');
      page.replaceChildren(...[decisionsEl(), error].filter((node) => node !== null));
      return report();
    }
    doc = read.doc;
    verified = store.load();
    paint();
  }

  return {
    el: root,
    show,
    current,
    dispose() {
      disposed = true;
      comments.dispose();
      window.removeEventListener('keydown', onKey, true);
    },
  };
}

export { createLedgerView };
export type { LedgerIdentity, LedgerView, LedgerViewOptions };
