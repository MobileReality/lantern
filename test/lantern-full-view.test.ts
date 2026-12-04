// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FullView = typeof import('../src/renderer/lib/lanternfullview');

let mod: FullView;
let view: HTMLElement;

const button = () => document.getElementById('pr-full-btn') as HTMLButtonElement;
const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

beforeEach(async () => {
  vi.resetModules();
  document.body.className = '';
  document.body.innerHTML = '<header id="appbar" class="appbar"><button id="mode-btn"></button><div id="dev-banner"></div></header><div id="lantern-tab"><div id="view"></div></div>';
  view = document.getElementById('view') as HTMLElement;
  mod = await import('../src/renderer/lib/lanternfullview');
});

afterEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
});

describe('full view button', () => {
  it('shares the first app bar row with the mode switch, so neither is pushed to a second row', () => {
    const css = readFileSync('src/renderer/workspace.css', 'utf8');
    const rule = (selector: string) => {
      const open = css.indexOf(`${selector} {`);
      if (open < 0) return '';
      const close = css.indexOf('}', open);
      return css.slice(open, close);
    };
    expect(rule('.appbar .pr-full-btn')).toContain('grid-row: 1;');
    expect(rule('.appbar .mode-switch')).toContain('grid-row: 1;');
  });

  it('is hidden while no pull request is being reviewed', () => {
    mod.reportReviewing(view, false);
    expect(button().hidden).toBe(true);
  });

  it('sits right after the mode switch inside the app bar', () => {
    mod.reportReviewing(view, true);
    const mode = document.getElementById('mode-btn') as HTMLElement;
    expect(mode.nextElementSibling).toBe(button());
    expect(button().parentElement).toBe(document.getElementById('appbar'));
    expect(button().dataset.tip).toBeTruthy();
  });

  it('shows with a pull request in a visible view and toggles the body class and label', () => {
    const resized = vi.fn();
    window.addEventListener('resize', resized);
    mod.reportReviewing(view, true);
    expect(button().hidden).toBe(false);
    expect(button().textContent).toBe('Full view');
    expect(button().getAttribute('aria-pressed')).toBe('false');

    button().click();
    expect(document.body.classList.contains('lt-pr-full')).toBe(true);
    expect(button().textContent).toBe('Exit full view');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(resized).toHaveBeenCalledTimes(1);

    button().click();
    expect(document.body.classList.contains('lt-pr-full')).toBe(false);
    expect(button().textContent).toBe('Full view');
    expect(resized).toHaveBeenCalledTimes(2);
    window.removeEventListener('resize', resized);
  });

  it('stays hidden while the view sits inside a hidden ancestor', () => {
    document.getElementById('lantern-tab')?.classList.add('hidden');
    mod.reportReviewing(view, true);
    expect(button().hidden).toBe(true);
  });

  it('hides and leaves full view when the view is hidden', async () => {
    mod.reportReviewing(view, true);
    button().click();
    document.getElementById('lantern-tab')?.classList.add('hidden');
    window.dispatchEvent(new Event('mr:lantern-front'));
    await flush();
    expect(button().hidden).toBe(true);
    expect(document.body.classList.contains('lt-pr-full')).toBe(false);
  });

  it('hides and leaves full view when the pull request goes away', () => {
    mod.reportReviewing(view, true);
    button().click();
    mod.reportReviewing(view, false);
    expect(button().hidden).toBe(true);
    expect(document.body.classList.contains('lt-pr-full')).toBe(false);
  });

  it('does not react to Escape', () => {
    mod.reportReviewing(view, true);
    button().click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.body.classList.contains('lt-pr-full')).toBe(true);
  });
});
