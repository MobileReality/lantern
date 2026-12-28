// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountKeymapEditor } from '../src/renderer/lib/keymap-editor';
import type { KeymapEditor } from '../src/renderer/lib/keymap-editor';
import { SETTING_DEFAULTS } from '../src/shared/settings-registry';
import type { SettingsSnapshot } from '../src/shared/settings-registry';
import type { KeyBinding } from '../src/shared/commands/keymap';
import type { PlatformName } from '../src/shared/platform';

const BINDINGS = 'keymap.bindings';

function snapshot(bindings: KeyBinding[] = [], overrides: Partial<SettingsSnapshot> = {}): SettingsSnapshot {
  return { values: { ...SETTING_DEFAULTS, [BINDINGS]: bindings }, modified: bindings.length ? [BINDINGS] : [], problems: [], writable: true, ...overrides };
}

let editor: KeymapEditor;
const update = vi.fn<(bindings: KeyBinding[]) => Promise<void>>();
const record = vi.fn();

function mount(initial = snapshot(), platform: PlatformName = 'mac') {
  const host = document.createElement('div');
  document.body.replaceChildren(host);
  editor = mountKeymapEditor(host, initial, { platform, update, record });
  return host;
}

const row = (command: string) => document.querySelector<HTMLElement>(`tr[data-command="${command}"]`)!;
const keysOf = (command: string) => [...row(command).querySelectorAll('.lt-key')].map((chip) => chip.textContent).join('');
const action = (command: string, name: string) => row(command).querySelector<HTMLButtonElement>(`.km-${name}`)!;
const note = () => document.querySelector('.km-note')!.textContent;
const search = () => document.querySelector<HTMLInputElement>('.st-search')!;

beforeEach(() => {
  update.mockReset().mockResolvedValue(undefined);
  record.mockReset();
});

describe('keymap editor', () => {
  it('lists every command under its category with the resolved key', () => {
    mount();
    expect(row('lantern.open').querySelector('.km-command')!.textContent).toBe('Lantern: Architecture map');
    expect(keysOf('lantern.open')).toBe('⌘⇧L');
    expect(row('lantern.open').querySelector('.km-unbound')).toBeNull();
    expect(row('memory.open').querySelector('.km-unbound')!.textContent).toBe('Not bound');
    expect(action('memory.open', 'remove').hidden).toBe(true);
    expect(action('lantern.open', 'reset').hidden).toBe(true);
    expect(document.querySelector('.st-count')!.textContent).toMatch(/^\d+ commands$/);
  });

  it('shows a custom key with its tag and the reset button', () => {
    mount(snapshot([{ key: 'mod+shift+l', command: '-lantern.open' }, { key: 'mod+r', command: 'lantern.open' }]), 'linux');
    expect(keysOf('lantern.open')).toBe('CtrlR');
    expect(row('lantern.open').querySelector('.km-tag')!.textContent).toBe('custom');
    expect(action('lantern.open', 'reset').hidden).toBe(false);
  });

  it('records a chord: tells main to route keys, writes the binding and stops', () => {
    mount();
    action('lantern.open', 'change').click();
    expect(record).toHaveBeenCalledWith(true);
    expect(row('lantern.open').classList.contains('km-recording')).toBe(true);
    expect(row('lantern.open').querySelector<HTMLElement>('.km-prompt')!.hidden).toBe(false);
    editor.recorded('mod+r');
    expect(record).toHaveBeenLastCalledWith(false);
    expect(editor.recording).toBe(false);
    expect(update).toHaveBeenCalledWith([
      { key: 'mod+shift+l', command: '-lantern.open' },
      { key: 'mod+r', command: 'lantern.open' },
    ]);
  });

  it('refuses a chord it cannot bind and keeps recording', () => {
    mount();
    action('lantern.open', 'change').click();
    editor.recorded('shift+r');
    expect(note()).toContain("won't work");
    editor.recorded('mod+enter');
    expect(note()).toContain("won't work");
    editor.recorded('mod+c');
    expect(note()).toBe('⌘C is a system shortcut and stays as it is; press another one.');
    expect(editor.recording).toBe(true);
    expect(update).not.toHaveBeenCalled();
    editor.recorded('escape');
    expect(editor.recording).toBe(false);
    expect(record).toHaveBeenLastCalledWith(false);
  });

  it('names the command that loses a key taken over by another', () => {
    mount();
    action('memory.open', 'change').click();
    editor.recorded('mod+shift+l');
    expect(note()).toBe('⌘⇧L was the shortcut of Lantern: Architecture map; it now runs Memory: Memory.');
    expect(update).toHaveBeenCalledWith([{ key: 'mod+shift+l', command: 'memory.open' }]);
  });

  it('removes and resets through the user layer, cancelling a recording in progress', () => {
    mount(snapshot([{ key: 'mod+m', command: 'memory.open' }]));
    action('settings.open', 'change').click();
    expect(editor.recording).toBe(true);
    action('lantern.open', 'remove').click();
    expect(editor.recording).toBe(false);
    expect(record).toHaveBeenLastCalledWith(false);
    expect(update).toHaveBeenLastCalledWith([
      { key: 'mod+m', command: 'memory.open' },
      { key: 'mod+shift+l', command: '-lantern.open' },
    ]);
    action('memory.open', 'reset').click();
    expect(update).toHaveBeenLastCalledWith([]);
  });

  it('re-renders on refresh, keeping the focused control, and stops recording on dispose', () => {
    mount();
    action('lantern.open', 'change').focus();
    action('lantern.open', 'change').click();
    editor.refresh(snapshot([{ key: 'mod+shift+l', command: '-lantern.open' }, { key: 'mod+r', command: 'lantern.open' }]));
    expect(keysOf('lantern.open')).toBe('⌘R');
    expect(document.activeElement).toBe(action('lantern.open', 'change'));
    expect(row('lantern.open').classList.contains('km-recording')).toBe(true);
    editor.dispose();
    expect(record).toHaveBeenLastCalledWith(false);
  });

  it('filters by category, title or key and clears the search on Escape', () => {
    mount();
    search().value = 'architecture map';
    search().dispatchEvent(new Event('input'));
    expect(row('lantern.open').hidden).toBe(false);
    expect(row('memory.open').hidden).toBe(true);
    search().value = 'settings';
    search().dispatchEvent(new Event('input'));
    const shown = [...document.querySelectorAll<HTMLElement>('.km-row:not([hidden])')];
    expect(shown.map((r) => r.classList.contains('km-alt'))).toEqual(shown.map((_r, i) => i % 2 === 1));
    search().value = '⌘⇧l';
    search().dispatchEvent(new Event('input'));
    expect(row('lantern.open').hidden).toBe(false);
    search().value = 'zzz';
    search().dispatchEvent(new Event('input'));
    expect(document.querySelector<HTMLElement>('.st-empty')!.hidden).toBe(false);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    search().dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(search().value).toBe('');
    expect(row('memory.open').hidden).toBe(false);
  });

  it('refuses to edit from a list settings.json holds but Lantern ignored, so it is never overwritten', () => {
    mount(snapshot([], { problems: ['"keymap.bindings": expected a list of { "key", "command" } entries, using the default'] }));
    expect(action('lantern.open', 'change').disabled).toBe(true);
    expect(action('lantern.open', 'remove').disabled).toBe(true);
    expect(note()).toContain('keymap.bindings list in settings.json has a problem');
  });

  it('says which command loses its key when Reset takes the default back', () => {
    mount(snapshot([{ key: 'mod+shift+l', command: 'memory.open' }]));
    action('lantern.open', 'reset').click();
    expect(note()).toBe('⌘⇧L was the shortcut of Memory: Memory; it now runs Lantern: Architecture map.');
    expect(update).toHaveBeenCalledWith([
      { key: 'mod+shift+l', command: 'memory.open' },
      { key: 'mod+shift+l', command: 'lantern.open' },
    ]);
  });

  it('stops recording when focus moves to another dialog', () => {
    mount();
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    action('lantern.open', 'change').focus();
    action('lantern.open', 'change').click();
    expect(action('lantern.open', 'change').getAttribute('aria-pressed')).toBe('true');
    elsewhere.focus();
    expect(editor.recording).toBe(false);
    expect(record).toHaveBeenLastCalledWith(false);
  });

  it('disables every control and explains when settings.json cannot be written', () => {
    mount(snapshot([], { writable: false }));
    expect(action('lantern.open', 'change').disabled).toBe(true);
    expect(note()).toContain("can't be changed");
  });
});
