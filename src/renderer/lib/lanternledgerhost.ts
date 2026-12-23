import type { LanternPr } from '../../main/lantern';
import type { LedgerFact, LedgerRead } from '../../shared/lantern-facts';
import { isLocalId } from '../../shared/local-review';
import { stateClass, stateLabel } from '@renderer/pr-info';
import type { FixStores } from './fixrequests/store';
import type { DecisionListItem } from './lanterndecisionlist';
import { createLedgerView } from './lanternledgerview';
import type { LedgerView } from './lanternledgerview';
import type { ReadDiff } from './prdiffmodal';
import type { ReadPrFile } from './prfilereader';
import type { ViewSegment } from './lanterntoolbar';

interface LedgerBar {
  on: boolean;
  local?: boolean;
}

interface LedgerHostOptions {
  project?: string;
  stores?: FixStores;
  language?: () => string;
  order?: (pr: LanternPr) => readonly string[];
  decisions?: (pr: LanternPr) => DecisionListItem[];
  openDecision?: (key: string, from: HTMLElement) => void;
  read?: (pr: string) => Promise<LedgerRead>;
  readDiff?: ReadDiff;
  readFile?: ReadPrFile;
  onChange(): void;
  onFact?(): void;
}

interface LedgerHost {
  el: HTMLElement;
  available(pr: LanternPr | undefined): boolean;
  request(pr: LanternPr | undefined, fresh?: boolean): void;
  paint(pr: LanternPr | undefined): void;
  bar(pr: LanternPr | undefined, on: boolean): LedgerBar | null;
  fact(pr: LanternPr | undefined): LedgerFact | null;
  dispose(): void;
}

const LEDGER_TITLE = 'The behaviour this pull request changes, fact by fact';
const LOCAL_LEDGER_TITLE = 'The behaviour this branch changes, fact by fact';
const UNREADABLE = 'this window cannot read it';

function ledgerSegment(bar: LedgerBar): ViewSegment {
  return { view: 'ledger', label: 'Ledger', on: bar.on, pr: true, tip: bar.local ? LOCAL_LEDGER_TITLE : LEDGER_TITLE };
}

function createLedgerHost(opts: LedgerHostOptions): LedgerHost {
  const host = document.createElement('div');
  host.className = 'lt-ledger-host';
  host.hidden = true;
  const reads = new Map<string, LedgerRead>();
  const asked = new Set<string>();
  const latest = new Map<string, string>();
  const views = new Map<string, LedgerView>();
  let disposed = false;

  const unreadable = (what: string) => Promise.reject(new Error(`${what}: ${UNREADABLE}`));
  const readers = {
    readDiff: opts.readDiff ?? (() => unreadable('diff')),
    readFile: opts.readFile ?? (() => unreadable('file')),
  };

  function request(pr: LanternPr | undefined, fresh = false) {
    if (!pr || !opts.read) return;
    const key = isLocalId(pr.id) ? `${pr.id}\0${pr.revision ?? ''}` : pr.id;
    const current = latest.get(pr.id) === key;
    latest.set(pr.id, key);
    if (!fresh && current && asked.has(key)) return;
    asked.add(key);
    const read = opts.read;
    void Promise.resolve()
      .then(() => read(pr.id))
      .then(
      (read) => {
        if (disposed || latest.get(pr.id) !== key) return;
        const before = reads.get(pr.id);
        reads.set(pr.id, read);
        if (JSON.stringify(before) !== JSON.stringify(read)) opts.onChange();
      },
      () => {
        asked.delete(key);
      },
    );
  }

  function available(pr: LanternPr | undefined) {
    return !!pr && reads.get(pr.id)?.present === true;
  }

  function viewFor(pr: LanternPr) {
    const key = `${pr.id}\0${pr.revision ?? pr.head ?? ''}`;
    let view = views.get(key);
    if (!view) {
      view = createLedgerView({ pr: pr.id, project: opts.project, stores: opts.stores, language: opts.language, order: () => opts.order?.(pr) ?? [], openDecision: (key, from) => opts.openDecision?.(key, from), ...readers, onFact: () => opts.onFact?.() });
      views.set(key, view);
    }
    return view;
  }

  return {
    el: host,
    available,
    request,
    paint(pr) {
      const read = pr ? reads.get(pr.id) : undefined;
      if (!pr || !read?.present) return host.replaceChildren();
      const view = viewFor(pr);
      view.show(read, { state: stateLabel(pr), stateClass: stateClass(pr), title: pr.title, branch: pr.branch, url: pr.url, decisions: opts.decisions?.(pr) ?? [] });
      host.replaceChildren(view.el);
    },
    bar: (pr, on) => (available(pr) ? { on, local: pr?.source === 'local' } : null),
    fact: (pr) => (pr && available(pr) ? viewFor(pr).current() : null),
    dispose() {
      disposed = true;
      views.forEach((view) => { view.dispose(); });
      views.clear();
    },
  };
}

export { createLedgerHost, ledgerSegment };
export type { LedgerBar, LedgerHost };
