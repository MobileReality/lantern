import type { ExtensionsPanel } from '@main/extensions';
import { msg } from '@shared/lang/messages';
import type { SettingsPanel } from '../lib/settings-editor';
import { activeProjectPath } from '../state';
import { el } from '../lib/util';

type RecordMode = ExtensionsPanel['recordModes'][number];

const REMOTE_ERROR_PREFIX = /^Error invoking remote method '[^']+': (Error: )?/;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(REMOTE_ERROR_PREFIX, '');

function choice(mode: RecordMode, checked: boolean, onPick: () => void): HTMLElement {
  const label = el('label', 'st-record-choice');
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'pr-record-mode';
  radio.value = mode;
  radio.checked = checked;
  radio.addEventListener('change', () => radio.checked && onPick());
  label.append(radio, el('span', 'st-record-label', msg(`settingsRecord.${mode}`)), el('span', 'st-record-tip', msg(`settingsRecord.${mode}Tip`)));
  return label;
}

async function mountRecordPanel(section: HTMLElement): Promise<boolean> {
  const project = activeProjectPath();
  let state: ExtensionsPanel;
  try {
    state = await window.ccmws.extensionsLoad(project);
  } catch {
    return false;
  }
  const desc = el('p', 'st-desc', msg('settingsRecord.hint'));
  const group = el('div', 'st-record');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', msg('settingsRecord.title'));
  const problem = el('p', 'st-record-problem');
  problem.setAttribute('role', 'alert');
  const saved = el('p', 'st-record-saved');
  saved.setAttribute('role', 'status');
  section.append(desc, group, problem, saved);

  function show(next: ExtensionsPanel): void {
    group.replaceChildren(...next.recordModes.map((mode) => choice(mode, mode === next.recordMode, () => void save(mode))));
    problem.textContent = next.recordModeProblem ? msg('settingsRecord.problem', { problem: next.recordModeProblem }) : '';
  }

  async function save(mode: RecordMode): Promise<void> {
    try {
      const next = await window.ccmws.extensionsRecordMode(project, mode);
      state = next;
      show(next);
      const refused = next.recordMode !== mode;
      saved.textContent = refused ? '' : msg('settingsRecord.saved', { mode: msg(`settingsRecord.${mode}`) });
      if (refused && next.error) problem.textContent = next.error;
    } catch (error) {
      show(state);
      saved.textContent = '';
      problem.textContent = msg('settingsRecord.saveFailed', { reason: errorMessage(error) });
    }
  }

  show(state);
  return true;
}

export const recordPanel: SettingsPanel = {
  id: 'pr-record',
  title: msg('settingsRecord.title'),
  keywords: msg('settingsRecord.keywords').split(' '),
  group: 'settings',
  mount: mountRecordPanel,
};
