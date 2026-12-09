interface Flasher {
  flash(card: HTMLElement): void;
  dispose(): void;
}

const FLASH_MS = 1600;

function createFlasher(): Flasher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    flash(card) {
      card.scrollIntoView?.({ block: 'center' });
      card.classList.add('lt-cm-flash');
      clearTimeout(timer);
      timer = setTimeout(() => card.classList.remove('lt-cm-flash'), FLASH_MS);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}

export { createFlasher };
export type { Flasher };
