// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternPr } from '../src/main/lantern';
import { mountPrStrip } from '../src/renderer/lib/lanternprs';

function pr(id: string): LanternPr {
  return { id, title: `pr ${id}`, url: '', branch: `feat/b${id}`, base: 'main', opened: '2026-12-01T00:00:00Z', head: 'abc', files: [], state: 'open', source: 'remote' };
}

let el: HTMLElement;
let onSelect: ReturnType<typeof vi.fn>;
let strip: HTMLElement;

function mount() {
  el = document.createElement('div');
  document.body.append(el);
  onSelect = vi.fn();
  const view = mountPrStrip({ el, onSelect });
  view.sync([pr('1'), pr('2'), pr('3')], null);
  strip = el.querySelector<HTMLElement>('.pr-chips') as HTMLElement;
  let left = 0;
  Object.defineProperty(strip, 'scrollWidth', { value: 900, configurable: true });
  Object.defineProperty(strip, 'clientWidth', { value: 300, configurable: true });
  Object.defineProperty(strip, 'scrollLeft', { get: () => left, set: (v: number) => (left = v), configurable: true });
}

const chip = () => el.querySelector<HTMLElement>('.pr-chip[data-pr="2"]') as HTMLElement;
const pointer = (target: EventTarget, type: string, x: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: x }));

beforeEach(mount);
afterEach(() => el.remove());

describe('PR chip strip drag scroll', () => {
  it('scrolls by the drag distance and does not open the chip under the pointer', async () => {
    strip.scrollLeft = 200;
    pointer(chip(), 'pointerdown', 300);
    pointer(window, 'pointermove', 180);
    expect(strip.scrollLeft).toBe(320);
    expect(strip.classList.contains('is-dragging')).toBe(true);
    pointer(window, 'pointerup', 180);
    chip().click();
    expect(strip.scrollLeft).toBe(320);
    expect(onSelect).not.toHaveBeenCalled();
    expect(strip.classList.contains('is-dragging')).toBe(false);
  });

  it('moves the strip by exactly 120px for a 120px drag', () => {
    pointer(chip(), 'pointerdown', 400);
    pointer(window, 'pointermove', 280);
    pointer(window, 'pointerup', 280);
    expect(strip.scrollLeft).toBe(120);
    chip().click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('still opens the chip on a click without movement', () => {
    pointer(chip(), 'pointerdown', 300);
    pointer(window, 'pointerup', 300);
    chip().click();
    expect(onSelect).toHaveBeenCalledWith('2');
    expect(strip.scrollLeft).toBe(0);
  });

  it('opens the chip on a click after a drag finished and the swallow lapsed', async () => {
    pointer(chip(), 'pointerdown', 300);
    pointer(window, 'pointermove', 200);
    pointer(window, 'pointerup', 200);
    await new Promise((r) => setTimeout(r, 5));
    chip().click();
    expect(onSelect).toHaveBeenCalledWith('2');
  });

  it('turns a vertical wheel into sideways scrolling', () => {
    const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 90 });
    chip().dispatchEvent(ev);
    expect(strip.scrollLeft).toBe(90);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('leaves a horizontal wheel to the browser', () => {
    const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 40 });
    chip().dispatchEvent(ev);
    expect(strip.scrollLeft).toBe(0);
    expect(ev.defaultPrevented).toBe(false);
  });

  it('shows grab only while the strip can scroll', () => {
    pointer(chip(), 'pointerover', 0);
    expect(strip.classList.contains('can-scroll')).toBe(true);
    Object.defineProperty(strip, 'scrollWidth', { value: 300, configurable: true });
    pointer(chip(), 'pointerover', 0);
    expect(strip.classList.contains('can-scroll')).toBe(false);
  });
});
