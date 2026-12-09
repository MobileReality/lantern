import { langFor } from './codeview';
import type { DiffRow } from './codeview';
import { diffLexicalLines } from './diffview';

const MAX_RUNNING = 2;
const TURN_TIMEOUT_MS = 8000;
const LINE = '.lt-ledger-line, .lt-ledger-gap';
const TYPE_OF: Record<string, DiffRow['type']> = { 'is-added': 'add', 'is-removed': 'del', 'is-context': 'ctx' };

interface Target {
  code: HTMLElement;
  text: string;
}

function typeOf(line: Element): DiffRow['type'] {
  const kind = [...line.classList].find((name) => name in TYPE_OF);
  return TYPE_OF[kind ?? 'is-context'];
}

function rowsOf(root: ParentNode) {
  const rows: DiffRow[] = [];
  const targets = new Map<number, Target>();
  let parent: Element | null = null;
  root.querySelectorAll(LINE).forEach((line) => {
    const code = line.querySelector<HTMLElement>('.lt-ledger-src');
    const apart = line.parentElement !== parent;
    parent = line.parentElement;
    if (!code || (apart && rows.length)) rows.push({ type: 'hunk', text: '' });
    if (!code) return;
    const text = code.textContent ?? '';
    targets.set(rows.length, { code, text });
    rows.push({ type: typeOf(line), code: text });
  });
  return { rows, targets };
}

async function paint(root: ParentNode, lang: string) {
  const { rows, targets } = rowsOf(root);
  if (!targets.size) return;
  const lexical = await diffLexicalLines(rows, lang);
  targets.forEach(({ code, text }, index) => {
    const html = lexical.get(index);
    if (html !== undefined && code.isConnected && code.textContent === text) code.innerHTML = html;
  });
}

const waiting: (() => void)[] = [];
let running = 0;

async function takeTurn() {
  if (running < MAX_RUNNING) {
    running += 1;
    return;
  }
  await new Promise<void>((resolve) => { waiting.push(resolve); });
}

function giveTurn() {
  const next = waiting.shift();
  if (next) next();
  else running -= 1;
}

async function colourLines(root: ParentNode, file: string) {
  const lang = langFor(file);
  if (!lang) return;
  await takeTurn();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TURN_TIMEOUT_MS);
  });
  try {
    await Promise.race([paint(root, lang), stalled]);
  } finally {
    clearTimeout(timer);
    giveTurn();
  }
}

export { TURN_TIMEOUT_MS, colourLines };
