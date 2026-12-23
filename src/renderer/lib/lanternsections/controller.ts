import type { LanternMap } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { applyDbFilters, clearDbFilters, readDbFilters, writeDbFilters } from './db';
import type { DbFilterState } from './db';
import { cleared } from './decision-filter';
import type { ClearTarget } from './decision-filter';
import { barHtml, decisionsIn, overlayHtml, sectionsIn, withLent } from './registry';
import { DECISIONS_PANEL, IMPORTANCE_ANY, KIND_ALL, applyDecisionFilter, copyText } from './search';
import type { DecisionEntry, DecisionFilter, ImportanceFilter, KindFilter } from './search';

const COPIED_MS = 1200;
const STICKY_HEAD_PX = 40;
const STICKY_GAP_PX = 4;

interface SectionsHost {
  root: HTMLElement;
  bar: HTMLElement;
  grid: HTMLElement;
  side: HTMLElement;
  main: HTMLElement;
  overlay: HTMLElement;
  onCite(path: string): void;
  onOpenCode?(path: string, symbol: string): void;
  onOpenRevision?(pr: string, path: string, symbol: string): void;
  onChange(id: string): void;
}

interface SectionsController {
  sync(data: LanternMap, platform: string): void;
  close(): void;
  openDecision(key: string, back?: () => void, lend?: () => DecisionEntry | null | undefined): void;
}

function mountSections(host: SectionsHost, remembered: string): SectionsController {
  const { root, bar, grid, side, main, overlay } = host;
  let data: LanternMap | null = null;
  let platform = '';
  let open: string | null = remembered || null;
  let shown: string | null = null;
  let lentPlatform: string | null = null;
  let lentEntry: DecisionEntry | null = null;
  let lending: (() => DecisionEntry | null | undefined) | null = null;
  let returnToOpener: (() => void) | null = null;
  let listening = false;
  const dbFilters = new Map<string, DbFilterState>();
  let decisionFilter: DecisionFilter = { query: '', kind: KIND_ALL, importance: IMPORTANCE_ANY };
  let stickyWatcher: ResizeObserver | null = null;

  function dbFilterKey(section: string) {
    return `${platform}\n${section}`;
  }

  function setOpen(id: string | null) {
    if (id === open) return;
    open = id;
    forgetOpening();
    host.onChange(id ?? '');
    render();
  }

  function forgetOpening() {
    lentPlatform = null;
    lentEntry = null;
    lending = null;
    returnToOpener = null;
  }

  function dismiss() {
    const back = returnToOpener;
    const active = document.activeElement;
    const leavingPanel = !active || active === document.body || overlay.contains(active);
    setOpen(null);
    if (leavingPanel) back?.();
  }

  function decisionsPlatform() {
    return lentPlatform ?? platform;
  }

  function platformHolding(map: LanternMap, key: string) {
    return [platform, ...map.platforms.map((p) => p.id), ''].find((id) => decisionsIn(map, id, new Set()).some((e) => e.key === key));
  }

  function focusBar(id: string | null) {
    [...bar.querySelectorAll<HTMLElement>('[data-section]')].find((b) => b.getAttribute('data-section') === id)?.focus();
  }

  function restoreFocus(before: { barId: string | null; dbControl: string | null; selection: number | null; inOverlay: boolean }, previous: string | null, opened: boolean, sameSection = false) {
    if (before.barId) focusBar(before.barId);
    else if (before.dbControl && sameSection) {
      const control = overlay.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-db-filters] [name="${before.dbControl}"]`);
      control?.focus({ preventScroll: true });
      if (control instanceof HTMLInputElement && before.selection !== null) control.setSelectionRange(before.selection, before.selection);
    }
    else if (before.inOverlay) {
      if (opened) overlay.focus({ preventScroll: true });
      else focusBar(previous);
    }
  }

  function render() {
    if (!data) return;
    const active = document.activeElement;
    const dbControl = active instanceof HTMLInputElement || active instanceof HTMLSelectElement ? active.closest('[data-db-filters]') && active.name : null;
    const before = {
      barId: active && bar.contains(active) ? (active.closest('[data-section]')?.getAttribute('data-section') ?? null) : null,
      dbControl: dbControl || null,
      selection: active instanceof HTMLInputElement ? active.selectionStart : null,
      inOverlay: !!active && overlay.contains(active),
    };
    const previous = shown;
    stickyWatcher?.disconnect();
    const scoped = sectionsIn(data, platform);
    const lent = open === DECISIONS_PANEL.id && (lentPlatform !== null || lentEntry !== null);
    if (open && !lent && !scoped.some((s) => s.id === open)) {
      open = null;
      forgetOpening();
      host.onChange('');
    }
    const sec = scoped.find((s) => s.id === open) ?? (lent ? DECISIONS_PANEL : undefined);
    bar.innerHTML = barHtml(data, platform, scoped, open);
    const sameSection = shown === open;
    const keep = overlay.querySelector('.sx-body')?.scrollTop ?? 0;
    overlay.hidden = !sec;
    grid.classList.toggle('sec-open', !!sec);
    side.hidden = !!sec;
    main.toggleAttribute('inert', !!sec);
    if (!sec) {
      stickyWatcher?.disconnect();
      overlay.textContent = '';
      shown = null;
      detachKeys();
      restoreFocus(before, previous, false);
      return;
    }
    overlay.innerHTML = overlayHtml(data, sec.type === 'decisions' ? decisionsPlatform() : platform, sec, new Set(data.nodes.map((n) => n.path)), !!host.onOpenCode, lentEntry);
    if (sec.type === 'decisions') {
      filterDecisions(decisionFilter, true);
      trackFilterHeight();
    }
    if (sec.type === 'db') {
      const state = dbFilters.get(dbFilterKey(sec.id));
      if (state) writeDbFilters(overlay, state);
      const normalized = readDbFilters(overlay);
      dbFilters.set(dbFilterKey(sec.id), normalized);
      applyDbFilters(overlay, normalized);
    }
    const body = overlay.querySelector('.sx-body');
    if (body && sameSection) body.scrollTop = keep;
    shown = open;
    attachKeys();
    restoreFocus(before, previous, true, sameSection);
  }

  function decisionEntriesNow() {
    return data ? withLent(decisionsIn(data, decisionsPlatform(), new Set(data.nodes.map((n) => n.path)), !!host.onOpenCode), lentEntry) : [];
  }

  function filterDecisions(next: DecisionFilter, restore = false) {
    const input = overlay.querySelector<HTMLInputElement>('[data-dec-filter]');
    if (!input) return;
    if (restore) input.value = next.query;
    decisionFilter = applyDecisionFilter(overlay, decisionEntriesNow(), next);
  }

  function clearDecisionFilter(target: ClearTarget) {
    filterDecisions(cleared(decisionFilter, target));
    overlay.querySelector<HTMLInputElement>('[data-dec-filter]')?.focus({ preventScroll: true });
  }

  function trackFilterHeight() {
    stickyWatcher?.disconnect();
    const form = overlay.querySelector<HTMLElement>('[data-dec-form]');
    const body = overlay.querySelector<HTMLElement>('.sx-body');
    if (!form || !body) return;
    const sync = () => {
      const height = form.getBoundingClientRect().height;
      body.style.setProperty('--dx-filter-h', `${height}px`);
      body.style.scrollPaddingTop = `${height + STICKY_HEAD_PX}px`;
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    stickyWatcher = new ResizeObserver(sync);
    stickyWatcher.observe(form);
  }

  function clearStickyHeading(row: HTMLElement) {
    const body = overlay.querySelector<HTMLElement>('.sx-body');
    const heading = row.closest('.dx-group')?.querySelector<HTMLElement>('.dx-group-head');
    if (!body || !heading) return;
    body.scrollTop += row.getBoundingClientRect().top - (heading.getBoundingClientRect().bottom + STICKY_GAP_PX);
  }

  function revealDecision(key: string) {
    const row = [...overlay.querySelectorAll<HTMLElement>('[data-dec-key]')].find((one) => one.dataset.decKey === key);
    if (!row) return;
    if (row.hidden) filterDecisions({ query: '', kind: KIND_ALL, importance: IMPORTANCE_ANY }, true);
    const fold = row.querySelector('details');
    if (fold) fold.open = true;
    row.scrollIntoView?.({ block: 'start' });
    clearStickyHeading(row);
    row.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
  }

  function copyDecision(button: HTMLElement) {
    const entry = decisionEntriesNow().find((e) => e.key === button.getAttribute('data-copy'));
    if (!entry) return;
    void navigator.clipboard.writeText(copyText(entry)).then(() => {
      button.textContent = msg('decisions.copied');
      setTimeout(() => { button.textContent = msg('decisions.copy'); }, COPIED_MS);
    });
  }

  function revealWithRelated(): DbFilterState | null {
    const current = readDbFilters(overlay);
    if (current.related) return null;
    const next = { ...current, related: true };
    writeDbFilters(overlay, next);
    applyDbFilters(overlay, next);
    return next;
  }

  function jumpToEntity(id: string) {
    const card = [...overlay.querySelectorAll<HTMLElement>('[data-entity-card]')].find((c) => c.getAttribute('data-entity-card') === id);
    if (!card) return;
    if (card.hidden) {
      const revealed = revealWithRelated();
      if (revealed && open) dbFilters.set(dbFilterKey(open), revealed);
      if (card.hidden) {
        const cleared = clearDbFilters(overlay);
        if (open) dbFilters.set(dbFilterKey(open), cleared);
      }
    }
    card.tabIndex = -1;
    card.scrollIntoView?.({ block: 'center' });
    card.focus({ preventScroll: true });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1200);
  }

  function openCite(btn: HTMLElement) {
    const [path, symbol, pr] = ['data-code', 'data-symbol', 'data-pr'].map((name) => btn.getAttribute(name) ?? '');
    if (pr) host.onOpenRevision?.(pr, path, symbol);
    else host.onOpenCode?.(path, symbol);
  }

  bar.addEventListener('click', (ev) => {
    const btn = (ev.target as Element).closest('button[data-section]');
    if (!btn) return;
    const id = btn.getAttribute('data-section');
    setOpen(id === open ? null : id);
  });

  overlay.addEventListener('click', (ev) => {
    const btn = (ev.target as Element).closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-close')) dismiss();
    else if (btn.hasAttribute('data-code')) openCite(btn);
    else if (btn.hasAttribute('data-copy')) copyDecision(btn);
    else if (btn.hasAttribute('data-dec-clear')) clearDecisionFilter(btn.getAttribute('data-dec-clear') as ClearTarget);
    else if (btn.hasAttribute('data-entity')) jumpToEntity(btn.getAttribute('data-entity') ?? '');
    else if (btn.hasAttribute('data-cite')) {
      const path = btn.getAttribute('data-cite') ?? '';
      setOpen(null);
      host.onCite(path);
    }
  });

  function updateFilters(ev: Event) {
    const target = ev.target as Element;
    if (target.matches('[data-dec-filter]')) {
      if (ev.type !== 'change') filterDecisions({ ...decisionFilter, query: (target as HTMLInputElement).value });
    }
    else if (target.matches('[data-dec-kind-input]')) filterDecisions({ ...decisionFilter, kind: (target as HTMLInputElement).value as KindFilter });
    else if (target.matches('[data-dec-importance-input]')) filterDecisions({ ...decisionFilter, importance: (target as HTMLInputElement).value as ImportanceFilter });
    else updateDbFilters(ev);
  }

  function updateDbFilters(ev: Event) {
    if (!(ev.target as Element).closest('[data-db-filters]') || !open) return;
    const state = readDbFilters(overlay);
    dbFilters.set(dbFilterKey(open), state);
    applyDbFilters(overlay, state);
  }

  overlay.addEventListener('input', updateFilters);
  overlay.addEventListener('change', updateFilters);

  overlay.addEventListener('reset', (ev) => {
    if (!(ev.target as Element).matches('[data-db-filters]') || !open) return;
    ev.preventDefault();
    dbFilters.set(dbFilterKey(open), clearDbFilters(overlay));
  });

  overlay.addEventListener('submit', (ev) => {
    if ((ev.target as Element).matches('[data-db-filters], [data-dec-form]')) ev.preventDefault();
  });

  function onKeydown(ev: KeyboardEvent) {
    if (!root.isConnected) return detachKeys();
    if (ev.key !== 'Escape' || !open || root.closest('.hidden, [hidden]') || document.querySelector('.modal:not(.hidden)')) return;
    const target = ev.target;
    if (target instanceof HTMLInputElement && target.type === 'search' && target.value && target.closest('[data-db-filters], [data-dec-form]')) {
      ev.preventDefault();
      ev.stopPropagation();
      target.value = '';
      updateFilters(ev);
      return;
    }
    dismiss();
  }

  function attachKeys() {
    if (!listening) document.addEventListener('keydown', onKeydown, true);
    listening = true;
  }

  function detachKeys() {
    document.removeEventListener('keydown', onKeydown, true);
    listening = false;
  }

  return {
    sync(next, nextPlatform) {
      data = next;
      if (nextPlatform !== platform) lentPlatform = null;
      platform = nextPlatform;
      const again = lending?.();
      if (again !== undefined) lentEntry = again;
      render();
    },
    close: () => setOpen(null),
    openDecision(key, back, lend) {
      if (!data) return;
      const lent = lend?.() ?? null;
      const holder = lent ? platform : platformHolding(data, key);
      if (holder === undefined) return;
      const opens = open !== DECISIONS_PANEL.id;
      open = DECISIONS_PANEL.id;
      lentPlatform = holder === platform ? null : holder;
      lentEntry = lent;
      lending = lent ? (lend ?? null) : null;
      returnToOpener = back ?? null;
      if (opens) host.onChange(open);
      render();
      revealDecision(key);
    },
  };
}

export { mountSections };
export type { SectionsController, SectionsHost };
