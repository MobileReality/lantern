interface LineSpan {
  start: number;
  end: number;
}

interface LineRow {
  line: number;
  row: HTMLElement;
  code: HTMLElement;
  anchor: HTMLElement;
}

interface RowShape {
  rows: string;
  code: string;
  number(row: HTMLElement): HTMLElement | null;
  anchor(row: HTMLElement): HTMLElement;
}

const REVIEW_ROWS: RowShape = {
  rows: '.cl.ctx, .cl.add',
  code: '.code',
  number: (row) => row.querySelectorAll<HTMLElement>('.ln')[1] ?? null,
  anchor: (row) => row,
};

const LEDGER_ROWS: RowShape = {
  rows: '.lt-ledger-line.is-added, .lt-ledger-line.is-context, .lt-ledger-cell.is-after.is-added, .lt-ledger-cell.is-after.is-context',
  code: '.lt-ledger-src',
  number: (row) => row.querySelector<HTMLElement>('.lt-ledger-ln:not(.is-old)'),
  anchor: (row) => row.closest<HTMLElement>('.lt-ledger-pair') ?? row,
};

function lineNumber(row: HTMLElement, shape: RowShape) {
  const line = Number(shape.number(row)?.textContent);
  return Number.isInteger(line) && line >= 1 ? line : null;
}

function lineRows(body: ParentNode | null, shape: RowShape = REVIEW_ROWS): LineRow[] {
  if (!body) return [];
  const rows: LineRow[] = [];
  for (const row of body.querySelectorAll<HTMLElement>(shape.rows)) {
    const code = row.querySelector<HTMLElement>(shape.code);
    const line = lineNumber(row, shape);
    if (code && line !== null) rows.push({ line, row, code, anchor: shape.anchor(row) });
  }
  return rows;
}

function rowOfNode(node: Node | null, shape: RowShape = REVIEW_ROWS): HTMLElement | null {
  const element = node instanceof Element ? node : (node?.parentElement ?? null);
  return element?.closest<HTMLElement>(shape.rows) ?? null;
}

function lineOf(row: HTMLElement, shape: RowShape = REVIEW_ROWS): number | null {
  return lineNumber(row, shape);
}

function spanBetween(a: number, b: number): LineSpan {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

function overlaps(range: Range, code: HTMLElement) {
  const whole = document.createRange();
  whole.selectNodeContents(code);
  return range.compareBoundaryPoints(Range.START_TO_END, whole) > 0 && range.compareBoundaryPoints(Range.END_TO_START, whole) < 0;
}

function selectedRows(body: HTMLElement | null): { rows: LineRow[]; range: Range } | null {
  const selection = document.getSelection();
  if (!body || !selection || !selection.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!body.contains(range.commonAncestorContainer)) return null;
  const rows = lineRows(body).filter((each) => overlaps(range, each.code));
  return rows.length ? { rows, range } : null;
}

function spanOfSelection(body: HTMLElement | null): LineSpan | null {
  const found = selectedRows(body);
  if (!found) return null;
  const lines = found.rows.map((each) => each.line);
  return { start: Math.min(...lines), end: Math.max(...lines) };
}

function textOfLines(body: ParentNode | null, span: LineSpan, shape: RowShape = REVIEW_ROWS) {
  return lineRows(body, shape)
    .filter((each) => each.line >= span.start && each.line <= span.end)
    .map((each) => (each.code.textContent ?? '').replace(/\s+$/, ''))
    .join('\n');
}

function lastClientRect(range: Range): DOMRect | null {
  const rects = typeof range.getClientRects === 'function' ? [...range.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0) : [];
  return rects[rects.length - 1] ?? null;
}

interface SelectionAnchor {
  span: LineSpan;
  rect: DOMRect;
}

function selectionAnchor(body: HTMLElement | null): SelectionAnchor | null {
  const found = selectedRows(body);
  if (!found) return null;
  const lines = found.rows.map((each) => each.line);
  const last = found.rows.reduce((best, each) => (each.line >= best.line ? each : best));
  return { span: { start: Math.min(...lines), end: Math.max(...lines) }, rect: lastClientRect(found.range) ?? last.code.getBoundingClientRect() };
}

export { LEDGER_ROWS, REVIEW_ROWS, lineOf, lineRows, rowOfNode, selectionAnchor, spanBetween, spanOfSelection, textOfLines };
export type { LineRow, LineSpan, RowShape, SelectionAnchor };
