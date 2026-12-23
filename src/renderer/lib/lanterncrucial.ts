import type { LanternGuideCrucial, LanternPr, LanternRelation } from '@main/lantern';
import { reviewNoun } from '../../shared/local-review';
import type { ReadDiff } from './prdiffmodal';
import { crucialModelOf } from './lanterncrucialmodel';
import { setTipCard } from '@renderer/tooltip';
import CHEVRON_ICON from '@renderer/assets/icons/chevron-down.svg';
import type { CrucialModel, CrucialPart, CrucialPartStatus } from './lanterncrucialmodel';

interface CrucialEntry {
  entry: LanternGuideCrucial;
  files: LanternPr['files'];
  relations: readonly LanternRelation[];
  incoming: readonly LanternRelation[];
}

interface CrucialDeps {
  pr: string;
  readDiff: ReadDiff;
  jump(line: number): void;
}

interface CrucialView {
  el: HTMLElement;
  dispose(): void;
}

interface FunctionRow {
  fn: string | null;
  fnLine: number;
  parts: CrucialPart[];
}

const SVG = 'http://www.w3.org/2000/svg';
const OPEN_KEY = 'lantern.crucialOpen';
let headCount = 0;
const MAX_USERS = 5;
const PART_H = 30;
const PART_GAP = 10;
const ROW = 16;
const PAD = 16;
const STATUS_WORD: Record<CrucialPartStatus, string> = { new: 'new', changed: 'changed', unchanged: 'unchanged' };

function fileName(path: string) {
  return path.split('/').pop() ?? path;
}

function newSideText(diff: string) {
  const lines: string[] = [];
  let line = 0;
  let inHunk = false;
  for (const row of diff.split('\n')) {
    const head = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
    if (head) {
      line = Number(head[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;
    if (row.startsWith('+') || row.startsWith(' ')) {
      lines[line - 1] = row.slice(1);
      line++;
    }
  }
  for (let i = 0; i < lines.length; i++) lines[i] ??= '';
  return lines.join('\n');
}

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

function label(parent: Element, x: number, y: number, value: string, cls: string) {
  const t = node('text', { x, y, class: cls }, parent);
  t.textContent = value;
  return t;
}

function measurer(host: HTMLElement) {
  const ctx = document.createElement('canvas').getContext('2d');
  const family = getComputedStyle(host).getPropertyValue('--lt-mono').trim() || 'ui-monospace, Menlo, monospace';
  return (value: string, size: number, weight = 400) => {
    if (!ctx) return value.length * size * 0.62;
    ctx.font = `${weight} ${size}px ${family}`;
    return ctx.measureText(value).width;
  };
}

function rowsOf(shown: readonly CrucialPart[], grouped: boolean) {
  if (!grouped) return shown.length ? [{ fn: null, fnLine: 0, parts: [...shown] }] : [];
  const rows: FunctionRow[] = [];
  for (const part of shown) {
    const row = rows.find((r) => r.fn === part.fn && (part.fn !== null || r.fnLine === part.fnLine));
    if (row) row.parts.push(part);
    else rows.push({ fn: part.fn, fnLine: part.fnLine, parts: [part] });
  }
  return rows;
}

function cardOf(title: string, note: string, detail: string) {
  const card = document.createElement('div');
  card.className = 'lt-crucial-card';
  const b = document.createElement('b');
  b.textContent = title;
  card.append(b);
  if (note) {
    const s = document.createElement('span');
    s.textContent = note;
    card.append(s);
  }
  const c = document.createElement('code');
  c.textContent = detail;
  card.append(c);
  return card;
}

function tipOn(anchors: readonly Element[], title: string, note: string, detail: string) {
  const plain = [title, note, detail].filter(Boolean).join(' \u00b7 ');
  for (const anchor of anchors) {
    anchor.setAttribute('data-tip', plain);
    setTipCard(anchor, () => cardOf(title, note, detail));
  }
  return plain;
}

function draw(model: CrucialModel, host: HTMLElement, deps: CrucialDeps, grouped: boolean) {
  const { shown, rest, users } = model;
  const rows = rowsOf(shown, grouped);
  const userList = users.slice(0, MAX_USERS);
  const width = measurer(host);
  const partW = Math.max(150, ...shown.map((p) => width(fileName(p.path), 12) + 40));
  const coreX = PAD + partW + 70;
  const coreW = Math.max(230, width(`◆ ${fileName(model.path)}`, 13, 600) + 30, ...rows.map((r) => width(r.fn ?? '', 12, 600) + 40), ...shown.map((p) => width(p.symbol, 11.5) + 60));
  const userW = Math.max(130, ...userList.map((u) => width(fileName(u.path), 12) + 28));
  const userX = coreX + coreW + 44;
  const totalW = userList.length ? userX + userW + PAD : coreX + coreW + PAD;

  const boxes: { row: FunctionRow; y: number; h: number; head: number }[] = [];
  let cursor = 46;
  for (const row of rows) {
    const head = row.fn ? 26 : 8;
    const h = head + row.parts.length * ROW;
    boxes.push({ row, y: cursor, h, head });
    cursor += h + 6;
  }
  const chipY = new Map<CrucialPart, number>();
  for (const box of boxes) {
    box.row.parts.forEach((p, i) => {
      chipY.set(p, box.y + box.head + 6 + i * ROW);
    });
  }
  const partY = shown.map((p) => (chipY.get(p) ?? 0) - PART_H / 2 - 4);
  for (let i = 1; i < partY.length; i++) partY[i] = Math.max(partY[i], partY[i - 1] + PART_H + PART_GAP);
  for (let i = partY.length - 2; i >= 0; i--) partY[i] = Math.min(partY[i], partY[i + 1] - PART_H - PART_GAP);
  const shift = 12 - Math.min(12, ...partY);
  const leftBottom = (partY.length ? partY[partY.length - 1] + shift + PART_H : 0) + (rest ? 30 : 0);
  const usersBottom = userList.length ? 20 + userList.length * 42 : 0;
  const height = Math.max(cursor + 10, leftBottom + 10, usersBottom + 10, 70);

  const svg = node('svg', { viewBox: `0 0 ${totalW} ${height}`, width: totalW, height, role: 'group', 'aria-label': `Parts joined in ${fileName(model.path)}` });
  const dim = (on: CrucialPart | null) => {
    svg.classList.toggle('dim', !!on);
    svg.querySelectorAll<SVGGElement>('[data-i]').forEach((g) => {
      g.classList.toggle('sel', on !== null && g.dataset.i === String(shown.indexOf(on)));
    });
  };
  const clearDim = () => dim(null);
  const hover = (g: Element, on: CrucialPart | null) => {
    g.addEventListener('mouseover', () => dim(on));
    g.addEventListener('focus', () => dim(on));
    g.addEventListener('mouseleave', clearDim);
    g.addEventListener('blur', clearDim);
  };
  const describe = (g: Element, role: string, plain: string) => {
    g.setAttribute('role', role);
    g.setAttribute('aria-label', plain);
  };
  const activate = (g: Element, line: number) => {
    g.setAttribute('tabindex', '0');
    const go = () => deps.jump(line);
    g.addEventListener('click', go);
    g.addEventListener('keydown', (ev) => {
      const key = (ev as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
        ev.preventDefault();
        go();
      }
    });
  };

  const core = node('g', { class: 'lt-crucial-core' }, svg);
  node('rect', { x: coreX, y: 6, width: coreW, height: height - 12, rx: 10 }, core);
  const coreName = label(core, coreX + 14, 28, `◆ ${fileName(model.path)}`, 'lt-crucial-name');
  coreName.setAttribute('tabindex', '0');
  describe(coreName, 'img', tipOn([coreName], fileName(model.path), model.why, model.path));
  hover(coreName, null);

  for (const box of boxes) {
    const g = node('g', { class: 'lt-crucial-fn', 'data-fn': box.row.fn ?? '' }, svg);
    node('rect', { x: coreX + 10, y: box.y, width: coreW - 20, height: box.h, rx: 6, class: box.row.fn ? 'fnbox' : 'fnbox plain' }, g);
    if (box.row.fn) {
      label(g, coreX + 20, box.y + 17, box.row.fn, 'lt-crucial-fnname');
      describe(g, 'button', tipOn([g], box.row.fn, '', `${model.path} · function · line ${box.row.fnLine}`));
      hover(g, null);
      activate(g, box.row.fnLine);
    }
  }

  shown.forEach((p, i) => {
    const g = node('g', { 'data-i': i, class: `lt-crucial-part c${p.color} ${p.status}` }, svg);
    const y = partY[i] + shift;
    const cy = chipY.get(p) ?? y;
    const mid = y + PART_H / 2;
    const right = PAD + partW;
    node('path', { d: `M${right},${mid} C${right + 45},${mid} ${coreX - 25},${cy - 4} ${coreX + 22},${cy - 4}`, class: 'wire' }, g);
    const box = node('rect', { x: PAD, y, width: partW, height: PART_H, rx: 7, class: 'part' }, g);
    node('circle', { cx: PAD + 14, cy: mid, r: 3.5, class: 'dot' }, g);
    label(g, PAD + 26, mid + 4, fileName(p.path), 'lt-crucial-file');
    node('circle', { cx: coreX + 26, cy: cy - 4, r: 4, class: 'chipdot' }, g);
    const chip = label(g, coreX + 36, cy, p.symbol, 'lt-crucial-chip');
    describe(g, p.line > 0 ? 'button' : 'img', tipOn([g, box, chip], p.symbol, p.label, `${p.path} · ${STATUS_WORD[p.status]}${p.line ? ` · line ${p.line}` : ''}`));
    hover(g, p);
    if (p.line > 0) activate(g, p.line);
  });
  if (rest) label(svg, PAD + 14, leftBottom - 6, `+${rest} unchanged`, 'lt-crucial-rest');

  userList.forEach((u, i) => {
    const y = 20 + i * 42;
    const g = node('g', { class: 'lt-crucial-user' }, svg);
    node('path', { d: `M${coreX + coreW},${y + 15} L${userX - 4},${y + 15}`, class: 'arrow' }, g);
    node('path', { d: `M${userX - 10},${y + 10} L${userX - 2},${y + 15} L${userX - 10},${y + 20}`, class: 'arrow' }, g);
    const box = node('rect', { x: userX, y, width: userW, height: 30, rx: 7, class: 'part' }, g);
    label(g, userX + 12, y + 19, fileName(u.path), 'lt-crucial-file');
    describe(g, 'img', tipOn([g, box], fileName(u.path), u.label, `${u.path} · uses ${u.symbols.join(', ') || fileName(model.path)}`));
    hover(g, null);
  });
  return svg;
}

function savedOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) !== '0';
  } catch {
    return true;
  }
}

function saveOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  } catch {}
}

function createCrucialView(crucial: CrucialEntry, deps: CrucialDeps): CrucialView {
  const name = fileName(crucial.entry.path);
  const el = document.createElement('section');
  el.className = 'lt-crucial';
  const headId = `lt-crucial-head-${++headCount}`;
  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'lt-crucial-head';
  head.id = headId;
  head.setAttribute('aria-label', `Where this ${reviewNoun(deps.pr)} joins up: ${name}`);
  head.innerHTML = `<span class="lt-crucial-chev">${CHEVRON_ICON}</span><span class="lt-crucial-mark" aria-hidden="true">\u25c6</span>`;
  const title = document.createElement('span');
  title.className = 'lt-crucial-title';
  title.textContent = name;
  head.append(title);
  const body = document.createElement('div');
  body.className = 'lt-crucial-body';
  body.setAttribute('role', 'region');
  body.setAttribute('aria-labelledby', headId);
  const map = document.createElement('div');
  map.className = 'lt-crucial-map';
  const why = document.createElement('p');
  why.className = 'lt-crucial-why';
  why.textContent = crucial.entry.why;
  body.append(map, why);
  el.append(head, body);

  let alive = true;
  let open = savedOpen();
  let requested = false;
  let result: Awaited<ReturnType<ReadDiff>> | null = null;
  let drawn = false;

  const paint = () => {
    if (!alive || !open || drawn || !result || !result.ok || result.binary) return;
    drawn = true;
    const model = crucialModelOf({ pr: { files: crucial.files }, crucial: crucial.entry, relations: crucial.relations, incoming: crucial.incoming, text: newSideText(result.diff), diff: result.diff });
    map.append(draw(model, el, deps, !result.truncated));
  };
  const request = () => {
    if (!open || requested) return;
    requested = true;
    deps
      .readDiff(deps.pr, crucial.entry.path)
      .then((res) => {
        result = res;
        paint();
      })
      .catch(() => {});
  };
  const apply = () => {
    head.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    request();
    paint();
  };
  head.addEventListener('click', () => {
    open = !open;
    saveOpen(open);
    apply();
  });
  apply();
  return {
    el,
    dispose() {
      alive = false;
      el.remove();
    },
  };
}

export { createCrucialView, newSideText };
export type { CrucialEntry, CrucialView };
