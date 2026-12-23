import { COMMANDS, commandTitle } from '../../shared/commands';
import type { CommandId } from '../../shared/commands';
import { bindableKey, isReservedKey } from '../../shared/commands/key-syntax';
import { isCustomized, keyChips, keyLabel, resolveUserKeymap, withBinding, withDefaultBinding, withoutBinding } from '../../shared/commands/keymap';
import type { KeyBinding } from '../../shared/commands/keymap';
import type { PlatformName } from '../../shared/platform';
import type { SettingsSnapshot } from '../../shared/settings-registry';
import { keyCaps } from './keycaps';
import { matchesWords } from './settings-search';
import { el } from './util';

export interface KeymapEditorDeps {
  platform: PlatformName;
  update(bindings: KeyBinding[]): Promise<void>;
  record(on: boolean): void;
}

export interface KeymapEditor {
  refresh(snapshot: SettingsSnapshot): void;
  focusSearch(): void;
  recorded(chord: string): void;
  readonly recording: boolean;
  dispose(): void;
}

const SEARCH_LABEL = 'Search shortcuts';
const PROMPT = 'Press the new shortcut… Esc cancels';
const NOT_WRITABLE_COPY = "settings.json has a problem, so shortcuts can't be changed until it's fixed.";
const INVALID_LIST_COPY = "The keymap.bindings list in settings.json has a problem and is ignored, so shortcuts can't be changed here until it's fixed.";
const BINDINGS_KEY = 'keymap.bindings';
const EMPTY_COPY = 'No commands match. Try fewer words.';

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function mountKeymapEditor(host: HTMLElement, initial: SettingsSnapshot, deps: KeymapEditorDeps): KeymapEditor {
  let snapshot = initial;
  let recordingCommand: CommandId | null = null;
  const modLabel = deps.platform === 'mac' ? '⌘' : 'Ctrl';

  const search = el('input', 'st-search');
  search.type = 'search';
  search.setAttribute('aria-label', SEARCH_LABEL);
  search.placeholder = SEARCH_LABEL;
  search.spellcheck = false;
  const count = el('span', 'st-count');
  count.setAttribute('role', 'status');
  const head = el('div', 'st-head');
  head.append(search, count);
  const note = el('p', 'km-note');
  note.setAttribute('role', 'status');
  const table = el('table', 'km-table');
  const columns = el('thead', 'km-columns');
  const columnRow = el('tr', '');
  for (const name of ['Command', 'Shortcut', '']) {
    const cell = el('th', '', name);
    cell.scope = 'col';
    columnRow.append(cell);
  }
  columns.append(columnRow);
  const rows = el('tbody', 'km-rows');
  const empty = el('p', 'st-empty', EMPTY_COPY);
  const body = el('div', 'km-body');
  body.append(note, table, empty);
  const root = el('div', 'st-editor km-editor');
  root.append(head, body);
  host.replaceChildren(root);

  const userBindings = () => snapshot.values[BINDINGS_KEY];
  // An invalid list reads as empty, so saving an edit made from it would replace what the person wrote.
  const listIgnored = () => snapshot.problems.some((problem) => problem.includes(`"${BINDINGS_KEY}"`));
  const editable = () => snapshot.writable && !listIgnored();
  const takenFrom = (key: string, command: CommandId) => {
    const previous = resolveUserKeymap(userBindings()).byKey.get(key);
    return previous && previous !== command ? `${keyLabel(key, deps.platform)} was the shortcut of ${commandTitle(previous)}; it now runs ${commandTitle(command)}.` : '';
  };

  function write(next: KeyBinding[]): void {
    setRecording(null);
    deps.update(next).catch(render);
  }

  function setRecording(command: CommandId | null): void {
    if ((recordingCommand !== null) !== (command !== null)) deps.record(command !== null);
    recordingCommand = command;
    for (const row of table.querySelectorAll<HTMLElement>('tr[data-command]')) {
      const on = row.dataset.command === command;
      row.classList.toggle('km-recording', on);
      row.querySelector('.km-prompt')!.toggleAttribute('hidden', !on);
      row.querySelector('.km-current')!.toggleAttribute('hidden', on);
      row.querySelector('.km-change')!.setAttribute('aria-pressed', String(on));
    }
  }

  function render(): void {
    const focused = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement : null;
    const focusedCommand = focused?.closest<HTMLElement>('tr[data-command]')?.dataset.command;
    const focusedClass = focused?.classList[0];
    const { byCommand } = resolveUserKeymap(userBindings());
    const user = userBindings();
    if (!editable()) note.textContent = snapshot.writable ? INVALID_LIST_COPY : NOT_WRITABLE_COPY;
    else if (note.textContent === INVALID_LIST_COPY || note.textContent === NOT_WRITABLE_COPY) note.textContent = '';
    rows.replaceChildren();
    table.replaceChildren(columns, rows);
    for (const command of COMMANDS) {
      const keys = byCommand.get(command.id);
      const customized = isCustomized(user, command.id);
      const row = el('tr', customized ? 'km-row km-custom' : 'km-row');
      row.dataset.command = command.id;
      const title = el('th', 'km-command', commandTitle(command.id));
      title.scope = 'row';
      const keyCell = el('td', 'km-keys');
      const current = el('span', 'km-current');
      current.append(keys ? keyCaps(keyChips(keys, deps.platform), deps.platform !== 'mac') : el('span', 'km-unbound', 'Not bound'));
      if (customized) current.append(el('span', 'km-tag', 'custom'));
      const prompt = el('span', 'km-prompt', PROMPT);
      prompt.setAttribute('role', 'status');
      prompt.hidden = true;
      keyCell.append(current, prompt);
      const actions = el('td', 'km-actions');
      const change = button('km-change', 'Change', () => setRecording(recordingCommand === command.id ? null : command.id));
      change.setAttribute('aria-label', `Change the shortcut of ${commandTitle(command.id)}`);
      const remove = button('km-remove', 'Remove', () => write(withoutBinding(user, command.id)));
      remove.setAttribute('aria-label', `Remove the shortcut of ${commandTitle(command.id)}`);
      remove.hidden = !keys;
      const reset = button('km-reset', 'Reset', () => {
        const fallback = command.schema.keys;
        note.textContent = fallback ? takenFrom(fallback, command.id) : '';
        write(withDefaultBinding(user, command.id));
      });
      reset.setAttribute('aria-label', `Reset the shortcut of ${commandTitle(command.id)}`);
      reset.hidden = !customized;
      for (const control of [change, remove, reset]) control.disabled = !editable();
      actions.append(change, remove, reset);
      row.append(title, keyCell, actions);
      rows.append(row);
    }
    applyFilter();
    if (!focused) return;
    const target = focusedCommand ? table.querySelector<HTMLElement>(`tr[data-command="${focusedCommand}"] .${focusedClass}:not([hidden])`) : null;
    (target ?? search).focus();
  }

  function applyFilter(): void {
    const text = search.value;
    const { byCommand } = resolveUserKeymap(userBindings());
    let shown = 0;
    for (const row of rows.querySelectorAll<HTMLElement>('tr[data-command]')) {
      const id = row.dataset.command as CommandId;
      const keys = byCommand.get(id);
      row.hidden = !matchesWords(`${commandTitle(id)} ${keys ? `${keys} ${keyLabel(keys, deps.platform)}` : ''}`, text);
      if (row.hidden) continue;
      row.classList.toggle('km-alt', shown % 2 === 1);
      shown++;
    }
    count.textContent = `${shown} ${shown === 1 ? 'command' : 'commands'}`;
    empty.hidden = shown > 0;
  }

  // Focus that moves to another dialog (the palette opened on top) would otherwise keep losing its keys to the recording.
  root.addEventListener('focusout', (e) => {
    if (e.relatedTarget instanceof Node && !root.contains(e.relatedTarget)) setRecording(null);
  });
  search.addEventListener('input', applyFilter);
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !search.value) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    search.value = '';
    applyFilter();
  });
  render();

  return {
    get recording() {
      return recordingCommand !== null;
    },
    refresh(next) {
      snapshot = next;
      render();
      if (recordingCommand) setRecording(recordingCommand);
    },
    focusSearch() {
      search.focus();
    },
    recorded(chord) {
      const command = recordingCommand;
      if (!command) return;
      if (chord === 'escape') return setRecording(null);
      const label = keyLabel(chord, deps.platform);
      if (!bindableKey(chord)) {
        note.textContent = isReservedKey(chord)
          ? `${label} is a system shortcut and stays as it is; press another one.`
          : `${label} won't work: a shortcut needs ${modLabel} or an F-key with a letter, digit or symbol.`;
        return;
      }
      note.textContent = takenFrom(chord, command);
      write(withBinding(userBindings(), command, chord));
    },
    dispose() {
      setRecording(null);
    },
  };
}
