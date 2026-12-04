const DRAG_THRESHOLD = 4;

function canScroll(strip: HTMLElement) {
  return strip.scrollWidth > strip.clientWidth;
}

function mountDragScroll(host: HTMLElement, selector: string) {
  let strip: HTMLElement | null = null;
  let startX = 0;
  let startLeft = 0;
  let dragging = false;
  let swallow = false;

  function move(ev: PointerEvent) {
    if (!strip) return;
    const dx = ev.clientX - startX;
    if (!dragging && Math.abs(dx) <= DRAG_THRESHOLD) return;
    if (!dragging) {
      dragging = true;
      strip.classList.add('is-dragging');
    }
    strip.scrollLeft = startLeft - dx;
  }

  function end() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    strip?.classList.remove('is-dragging');
    swallow = dragging;
    dragging = false;
    strip = null;
    if (swallow) setTimeout(() => (swallow = false), 0);
  }

  host.addEventListener('pointerdown', (ev) => {
    const found = (ev.target as Element).closest<HTMLElement>(selector);
    if (!found || ev.button !== 0 || !canScroll(found)) return;
    swallow = false;
    strip = found;
    startX = ev.clientX;
    startLeft = found.scrollLeft;
    dragging = false;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });

  host.addEventListener('dragstart', (ev) => {
    if ((ev.target as Element).closest(selector)) ev.preventDefault();
  });

  host.addEventListener(
    'click',
    (ev) => {
      if (!swallow) return;
      swallow = false;
      ev.stopPropagation();
      ev.preventDefault();
    },
    true,
  );

  host.addEventListener(
    'wheel',
    (ev) => {
      const found = (ev.target as Element).closest<HTMLElement>(selector);
      if (!found || ev.deltaX !== 0 || ev.deltaY === 0 || !canScroll(found)) return;
      found.scrollLeft += ev.deltaY;
      ev.preventDefault();
    },
    { passive: false },
  );

  host.addEventListener('pointerover', (ev) => {
    const found = (ev.target as Element).closest<HTMLElement>(selector);
    if (found) found.classList.toggle('can-scroll', canScroll(found));
  });
}

export { DRAG_THRESHOLD, mountDragScroll };
