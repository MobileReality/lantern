import { mountKeymapEditor } from '../lib/keymap-editor';
import type { KeymapEditor } from '../lib/keymap-editor';
import { onSettingsChanged, settingsSnapshot } from '../lib/settings-state';
import { currentPlatform } from '../lib/util';
import { registerCommand } from '../commands';
import { closeModals, openDialog, saveSetting } from './settings';

const TITLE_ID = 'km-dialog-title';

let active: KeymapEditor | null = null;

function openKeymap(opener: Element | null): void {
  openDialog({ className: 'km-modal', titleId: TITLE_ID, title: 'Keyboard shortcuts', closeLabel: 'Close keyboard shortcuts' }, opener, (host, status) => {
    const editor = mountKeymapEditor(host, settingsSnapshot(), {
      platform: currentPlatform(),
      update: (bindings) => saveSetting('keymap.bindings', bindings, status),
      record: (on) => window.ccmws.keymapRecord(on),
    });
    const unsubscribe = onSettingsChanged(() => editor.refresh(settingsSnapshot()));
    active = editor;
    editor.focusSearch();
    return {
      // While recording, main keeps every chord (Escape included) and sends it back as keymap:recorded.
      keepsEscape: () => editor.recording,
      dispose() {
        unsubscribe();
        editor.dispose();
        active = null;
      },
    };
  });
}

registerCommand('settings.keymap', () => {
  if (active) return active.focusSearch();
  if (!closeModals()) return;
  openKeymap(document.activeElement);
});
window.ccmws.onKeyRecorded((chord) => active?.recorded(chord));
