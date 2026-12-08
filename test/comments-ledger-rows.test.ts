// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { LEDGER_ROWS, lineRows, textOfLines } from '../src/renderer/lib/comments/rows';

afterEach(() => {
  document.body.replaceChildren();
});

function unified() {
  const body = document.createElement('div');
  body.className = 'lt-ledger-uni';
  body.innerHTML = [
    '<div class="lt-ledger-line is-context"><span class="lt-ledger-ln is-old">3</span><span class="lt-ledger-ln is-new">3</span><span class="lt-ledger-sign"></span><code class="lt-ledger-src">keep</code></div>',
    '<div class="lt-ledger-line is-removed"><span class="lt-ledger-ln is-old">4</span><span class="lt-ledger-ln is-new"></span><span class="lt-ledger-sign">−</span><code class="lt-ledger-src">gone</code></div>',
    '<div class="lt-ledger-line is-added"><span class="lt-ledger-ln is-old"></span><span class="lt-ledger-ln is-new">4</span><span class="lt-ledger-sign">+</span><code class="lt-ledger-src">new</code></div>',
  ].join('');
  return body;
}

function sideBySide() {
  const body = document.createElement('div');
  body.className = 'lt-ledger-sbs';
  body.innerHTML = [
    '<div class="lt-ledger-pair"><div class="lt-ledger-cell is-before is-removed"><span class="lt-ledger-ln">4</span><span class="lt-ledger-sign">−</span><code class="lt-ledger-src">gone</code></div><div class="lt-ledger-cell is-after is-added"><span class="lt-ledger-ln">4</span><span class="lt-ledger-sign">+</span><code class="lt-ledger-src">new</code></div></div>',
    '<div class="lt-ledger-pair"><div class="lt-ledger-cell is-before is-blank"><span class="lt-ledger-ln"></span><span class="lt-ledger-sign"></span><code class="lt-ledger-src"></code></div><div class="lt-ledger-cell is-after is-context"><span class="lt-ledger-ln">5</span><span class="lt-ledger-sign"></span><code class="lt-ledger-src">tail</code></div></div>',
  ].join('');
  return body;
}

describe('the numbered rows of a Ledger diff or drawer', () => {
  it('lists the context and added rows of the unified layout by their new line number, not the removed ones', () => {
    const body = unified();

    expect(lineRows(body, LEDGER_ROWS).map((row) => row.line)).toEqual([3, 4]);
    expect(textOfLines(body, { start: 3, end: 4 }, LEDGER_ROWS)).toBe('keep\nnew');
  });

  it('lists only the After cells of the side-by-side layout and anchors a comment on the pair', () => {
    const body = sideBySide();
    const rows = lineRows(body, LEDGER_ROWS);

    expect(rows.map((row) => row.line)).toEqual([4, 5]);
    expect(rows.map((row) => row.anchor.className)).toEqual(['lt-ledger-pair', 'lt-ledger-pair']);
    expect(textOfLines(body, { start: 4, end: 5 }, LEDGER_ROWS)).toBe('new\ntail');
  });

  it('finds no review rows in a Ledger body and no Ledger rows in a review body', () => {
    const review = document.createElement('div');
    review.innerHTML = '<div class="cl add"><span class="ln"></span><span class="ln">1</span><span class="code">x</span></div>';

    expect(lineRows(unified())).toEqual([]);
    expect(lineRows(review, LEDGER_ROWS)).toEqual([]);
    expect(lineRows(review).map((row) => row.line)).toEqual([1]);
  });
});
