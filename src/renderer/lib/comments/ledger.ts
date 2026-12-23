import { fixPresets } from '../../../shared/lang/fix-requests';
import type { IntentId } from '../../../shared/lang/fix-requests';
import { browserChoiceBackend, intentOf } from '../fixrequests/intent';
import type { CopyChoice } from '../fixrequests/intent';
import { LEDGER_PATH, hasRange, isLinePlace } from '../fixrequests/model';
import type { FixItem, FixPlace, LinePlace, SlotPlace } from '../fixrequests/model';
import { itemKey, placeHeading, placeKey } from '../fixrequests/place';
import { createFixStores } from '../fixrequests/store';
import type { FixStores } from '../fixrequests/store';
import { el } from '../util';
import { isLocalId } from '../../../shared/local-review';
import { createCommentBox } from './box';
import { createCardPool, linesLabel, whereLabel } from './card';
import { copyFixRequests } from './copy';
import { createFlasher } from './flash';
import { createGutter } from './gutter';
import type { Gutter } from './gutter';
import { createCommentLayer, reconcile } from './layer';
import type { CommentLayer } from './layer';
import { LEDGER_ROWS, textOfLines } from './rows';
import type { LineSpan } from './rows';
import { countLabel, createCommentTools } from './tools';

interface LedgerCopyInfo {
  title: string;
  branch: string;
  order: readonly string[];
}

interface LedgerCommentsOptions {
  pr: string;
  project?: string;
  root: HTMLElement;
  stores?: FixStores;
  language?: () => string;
  copy?: (text: string) => Promise<void>;
  info(): LedgerCopyInfo;
  onOpen(item: FixItem): void;
}

interface LedgerComments {
  tools: HTMLElement;
  slot(place: SlotPlace): HTMLElement;
  bind(button: HTMLButtonElement, place: SlotPlace): void;
  lines(body: HTMLElement, place: LinePlace, path: string): void;
  beginPaint(): void;
  releaseDiff(fact: string): void;
  releaseDrawer(): void;
  reveal(id: string): void;
  dispose(): void;
}

interface Surface {
  key: string;
  body: HTMLElement;
  layer: CommentLayer;
  gutter: Gutter;
}

type Open = { kind: 'new'; place: FixPlace; path: string; span: LineSpan | null } | { kind: 'edit'; id: string };

const NOT_SHOWN = 'None of these lines is shown here.';

function createLedgerComments(options: LedgerCommentsOptions): LedgerComments {
  const store = (options.stores ?? createFixStores()).forPr(options.project, options.pr);
  const flasher = createFlasher();
  const choiceBackend = browserChoiceBackend(options.project);
  const writeClipboard = options.copy ?? ((text: string) => navigator.clipboard.writeText(text));
  const slots = new Map<string, HTMLElement>();
  const buttons = new Map<string, HTMLButtonElement>();
  const surfaces = new Map<string, Surface>();
  let open: Open | null = null;
  let preview: { key: string; span: LineSpan } | null = null;
  let pendingFlash: string | null = null;

  const pool = createCardPool({ onEdit: startEdit, onDelete: removeItem }, new Set());
  const box = createCommentBox({ onSave: save, onCancel: () => closeBox(true) });
  const tools = createCommentTools({ onCopy: () => void copyAll(), onChoice: chooseCopyIntent, onOpen: options.onOpen });
  const unsubscribe = store.onChange(paintAll);
  tools.word(isLocalId(options.pr));

  const find = (id: string) => store.items().find((item) => item.id === id);
  const say = (text: string) => tools.say(text);
  const followedIntent = () => intentOf({}, choiceBackend.load());

  function openKey() {
    if (!open) return null;
    if (open.kind === 'new') return placeKey(open.place, open.path);
    const item = find(open.id);
    return item ? itemKey(item) : null;
  }

  function openSpan(): LineSpan | null {
    if (!open) return null;
    if (open.kind === 'new') return open.span;
    const item = find(open.id);
    return item && hasRange(item) ? { start: item.start, end: item.end } : null;
  }

  function itemsAt(key: string) {
    return store.items().filter((item) => itemKey(item) === key);
  }

  function fillSlot(key: string, slot: HTMLElement) {
    const editing = open?.kind === 'edit' ? open.id : null;
    const nodes = itemsAt(key)
      .filter((item) => !isLinePlace(item.place))
      .map((item) => (item.id === editing ? box.el : pool.card(item)));
    if (open?.kind === 'new' && !open.span && placeKey(open.place, open.path) === key) nodes.push(box.el);
    reconcile(slot, nodes);
  }

  function boxPlacement(key: string) {
    const span = openSpan();
    if (!open || !span || openKey() !== key) return null;
    return { el: box.el, line: span.end, replaces: open.kind === 'edit' ? open.id : undefined };
  }

  function highlightOf(key: string) {
    return (preview?.key === key ? preview.span : null) ?? (openKey() === key ? openSpan() : null);
  }

  function keepBoxFocus() {
    if (box.wantsFocus() && box.isOpen() && box.el.isConnected && !box.el.contains(document.activeElement)) box.focus(false);
  }

  function tryFlash() {
    if (!pendingFlash) return;
    const card = [...options.root.querySelectorAll<HTMLElement>('.lt-cm-card')].find((each) => each.dataset.cmId === pendingFlash);
    if (!card) return;
    pendingFlash = null;
    flasher.flash(card);
  }

  function paintTools() {
    tools.paint({ items: store.items(), order: options.info().order, canComment: true, choice: choiceBackend.load() });
  }

  function paintAll() {
    for (const [key, slot] of slots) fillSlot(key, slot);
    for (const surface of surfaces.values()) surface.layer.sync();
    paintTools();
    keepBoxFocus();
    pool.keep(new Set(store.items().map((item) => item.id)));
    tryFlash();
  }

  function chooseCopyIntent(choice: CopyChoice) {
    choiceBackend.save(choice);
    paintTools();
  }

  function startNew(place: FixPlace, path: string, span: LineSpan | null) {
    closeBox(false);
    open = { kind: 'new', place, path, span };
    preview = null;
    box.open({ heading: placeHeading(place, span ? linesLabel(span.start, span.end) : null), submit: 'Save', comment: '', preset: '', fallback: followedIntent(), presets: fixPresets(options.language?.()) });
    paintAll();
    focusBox();
  }

  function startEdit(item: FixItem) {
    closeBox(false);
    open = { kind: 'edit', id: item.id };
    box.open({ heading: `Edit the comment on ${whereLabel(item).toLowerCase()}`, submit: 'Save', comment: item.comment, preset: item.preset ?? '', intent: item.intent, fallback: followedIntent(), presets: fixPresets(options.language?.()) });
    paintAll();
    focusBox();
  }

  function focusBox() {
    box.focus();
    box.el.scrollIntoView?.({ block: 'nearest' });
  }

  function restoreFocus(key: string | null, span: LineSpan | null, editId?: string) {
    const edit = editId ? pool.edit(editId) : null;
    if (edit) return edit.focus();
    const gutter = key ? surfaces.get(key)?.gutter : undefined;
    if (gutter && span) return gutter.focusLine(span.end);
    if (key) buttons.get(key)?.focus();
  }

  function closeBox(restore: boolean) {
    const was = open;
    const key = openKey();
    const span = openSpan();
    open = null;
    preview = null;
    box.close();
    paintAll();
    if (restore && was) restoreFocus(key, span, was.kind === 'edit' ? was.id : undefined);
  }

  function save(result: { comment: string; preset: string; intent?: IntentId }) {
    if (!open) return;
    const preset = result.preset || undefined;
    const { intent } = result;
    if (open.kind === 'edit') {
      store.update(open.id, { preset, intent, comment: result.comment });
      say('Comment saved');
      return closeBox(true);
    }
    const { place, path, span } = open;
    const body = surfaces.get(placeKey(place, path))?.body ?? null;
    const code = span ? textOfLines(body, span, LEDGER_ROWS) : '';
    if (span && !code.trim()) return box.fail(NOT_SHOWN);
    store.add({ path, place, ...(span ? { start: span.start, end: span.end, code } : {}), preset, intent, comment: result.comment });
    say('Comment added');
    closeBox(true);
  }

  function removeItem(item: FixItem) {
    store.remove(item.id);
    say('Comment deleted');
    restoreFocus(itemKey(item), hasRange(item) ? { start: item.start, end: item.end } : null);
  }

  async function copyAll() {
    const items = store.items();
    if (!items.length) return;
    const { title, branch, order } = options.info();
    const copied = await copyFixRequests({ pr: { id: options.pr, title, branch }, items, order, choice: choiceBackend.load(), language: options.language?.(), write: writeClipboard });
    if (!copied) return tools.copied(false);
    tools.copied(true);
    say(`${countLabel(items.length)} copied`);
  }

  function disposeSurface(surface: Surface) {
    surface.layer.dispose();
    surface.gutter.dispose();
    surfaces.delete(surface.key);
  }

  function releaseWhere(matches: (key: string) => boolean) {
    for (const surface of [...surfaces.values()]) if (matches(surface.key)) disposeSurface(surface);
  }

  return {
    tools: tools.el,
    slot(place) {
      const key = placeKey(place, LEDGER_PATH);
      const slot = el('div', 'lt-ledger-cm');
      slots.set(key, slot);
      fillSlot(key, slot);
      tryFlash();
      return slot;
    },
    bind(button, place) {
      const key = placeKey(place, LEDGER_PATH);
      buttons.set(key, button);
      button.setAttribute('aria-label', placeHeading(place, null));
      button.addEventListener('click', () => startNew(place, LEDGER_PATH, null));
    },
    lines(body, place, path) {
      if (place.kind === 'drawer') releaseWhere((key) => key.startsWith('drawer|'));
      const key = placeKey(place, path);
      const old = surfaces.get(key);
      if (old) disposeSurface(old);
      const gutter = createGutter({
        body,
        shape: LEDGER_ROWS,
        onPreview: (span) => {
          preview = span ? { key, span } : null;
          for (const each of surfaces.values()) each.layer.paintHighlight();
        },
        onComment: (span) => startNew(place, path, span),
      });
      const layer = createCommentLayer(
        body,
        {
          items: () => itemsAt(key).filter((item) => hasRange(item)),
          card: (item) => pool.card(item),
          highlight: () => highlightOf(key),
          box: () => boxPlacement(key),
          note: () => null,
          synced: () => {
            gutter.ensure();
            keepBoxFocus();
            tryFlash();
          },
        },
        LEDGER_ROWS,
      );
      surfaces.set(key, { key, body, layer, gutter });
    },
    beginPaint() {
      slots.clear();
      buttons.clear();
      releaseWhere((key) => key.startsWith('diff|'));
    },
    releaseDiff(fact) {
      releaseWhere((key) => key.startsWith(`diff|${fact}|`));
    },
    releaseDrawer() {
      releaseWhere((key) => key.startsWith('drawer|'));
    },
    reveal(id) {
      pendingFlash = id;
      tryFlash();
    },
    dispose() {
      unsubscribe();
      flasher.dispose();
      releaseWhere(() => true);
      tools.dispose();
    },
  };
}

export { createLedgerComments };
export type { LedgerComments, LedgerCommentsOptions, LedgerCopyInfo };
