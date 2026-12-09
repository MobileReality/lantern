import { msg } from '@shared/lang/messages';
import CLOSE_ICON from '@renderer/assets/icons/close.svg';
import OVERVIEW_ICON from '@renderer/assets/icons/panel-overview.svg';
import { focusableIn } from './modal-focus';
import { panelToggleHtml } from './lanterntoolbar';

interface OverviewDrawer {
  readonly el: HTMLElement;
  readonly id: string;
  isOpen(): boolean;
  set(open: boolean, quiet?: boolean): void;
  fill(html: string): void;
  dispose(): void;
}

type OverviewChange = (open: boolean, hadFocus: boolean) => void;

function overviewId(uid: string) {
  return `lt-overview-${uid || 'view'}`;
}

function drawerMarkup(id: string) {
  const label = msg('overview.label');
  return (
    '<div class="lt-overview-scrim" hidden></div>' +
    `<aside class="lt-side lt-overview" id="${id}" role="region" aria-label="${label}" hidden>` +
    `<button type="button" class="lt-overview-close" data-overview aria-label="${msg('overview.close')}" data-tip="${msg('overview.close')}">${CLOSE_ICON}</button>` +
    '<div class="lt-overview-body"></div></aside>'
  );
}

function mountOverviewDrawer(grid: HTMLElement, uid: string, onChange: OverviewChange): OverviewDrawer {
  const id = overviewId(uid);
  grid.insertAdjacentHTML('beforeend', drawerMarkup(id));
  const el = grid.querySelector<HTMLElement>(`#${id}`) as HTMLElement;
  const scrim = grid.querySelector<HTMLElement>('.lt-overview-scrim') as HTMLElement;
  const body = el.querySelector<HTMLElement>('.lt-overview-body') as HTMLElement;
  let open = false;

  function set(next: boolean, quiet = false) {
    if (next === open) return;
    const hadFocus = el.contains(document.activeElement);
    open = next;
    el.hidden = !next;
    scrim.hidden = !next;
    if (next) (el.querySelector<HTMLElement>('.lt-overview-close') ?? focusableIn(el)[0])?.focus({ preventScroll: true });
    if (!quiet) onChange(next, hadFocus);
  }

  const onScrim = () => set(false);
  scrim.addEventListener('click', onScrim);

  return {
    el,
    id,
    isOpen: () => open,
    set,
    fill(html) {
      const keep = el.scrollTop;
      body.innerHTML = html;
      el.scrollTop = keep;
    },
    dispose() {
      scrim.removeEventListener('click', onScrim);
    },
  };
}

function overviewButtonHtml(open: boolean, id: string, held = false) {
  if (held) {
    const toggle = panelToggleHtml({ icon: OVERVIEW_ICON, label: msg('overview.open'), kind: 'lt-overview-toggle', attrs: `data-overview disabled aria-expanded="false" aria-controls="${id}"` });
    return `<span class="lt-overview-held" data-tip="${msg('overview.held')}">${toggle}</span>`;
  }
  const attrs = `data-overview aria-expanded="${open}" aria-controls="${id}" data-tip="${msg(open ? 'overview.close' : 'overview.label')}"`;
  return panelToggleHtml({ icon: OVERVIEW_ICON, label: msg('overview.open'), kind: 'lt-overview-toggle', attrs });
}

export { mountOverviewDrawer, overviewButtonHtml, overviewId };
export type { OverviewDrawer };
