import { chordForInput, resolveUserKeymap } from '../../shared/commands/keymap';
import type { KeyBinding, KeyInput, Keymap } from '../../shared/commands/keymap';
import type { PlatformName } from '../../shared/platform';

const SHARED_WITH_MENU = new Set(['editor.devtools']);

export interface CommandTarget {
  send(channel: string, ...args: unknown[]): void;
}

export interface KeyedContents extends CommandTarget {
  hostWebContents?: CommandTarget | null;
  on(event: 'before-input-event', listener: (event: { preventDefault(): void }, input: KeyInput) => void): unknown;
  on(event: 'did-navigate' | 'render-process-gone' | 'destroyed', listener: () => void): unknown;
}

export interface CommandKeysDeps<T extends CommandTarget> {
  platform: PlatformName;
  bindings: () => readonly KeyBinding[];
  isTrusted: (target: T) => boolean;
}

export function createCommandKeys<T extends CommandTarget>({ platform, bindings, isTrusted }: CommandKeysDeps<T>) {
  let resolved: Keymap | undefined;
  const keymap = () => (resolved ??= resolveUserKeymap(bindings()));
  const recording = new WeakSet<CommandTarget>();

  return {
    refresh() {
      resolved = undefined;
    },
    keymap,
    record(contents: T, on: boolean) {
      if (on && isTrusted(contents)) recording.add(contents);
      else recording.delete(contents);
    },
    attach(contents: KeyedContents & T) {
      // A page that reloads or crashes mid-recording has no editor left to receive the chords.
      for (const gone of ['did-navigate', 'render-process-gone', 'destroyed'] as const) contents.on(gone, () => recording.delete(contents));
      contents.on('before-input-event', (event, input) => {
        if (contents.hostWebContents) return;
        const chord = chordForInput(input, platform);
        if (chord === undefined || !isTrusted(contents)) return;
        if (recording.has(contents)) {
          event.preventDefault();
          contents.send('keymap:recorded', chord);
          return;
        }
        const id = keymap().byKey.get(chord);
        if (!id) return;
        if (!SHARED_WITH_MENU.has(id)) event.preventDefault();
        contents.send('command:run', id);
      });
    },
  };
}
