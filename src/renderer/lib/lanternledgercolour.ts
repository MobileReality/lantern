import { langFor } from './codeview';
import type { DiffRow } from './codeview';
import { diffLexicalLines } from './diffview';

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

async function colourLines(root: ParentNode, file: string) {
  const lang = langFor(file);
  if (!lang) return;
  const { rows, targets } = rowsOf(root);
  if (!targets.size) return;
  const lexical = await diffLexicalLines(rows, lang);
  targets.forEach(({ code, text }, index) => {
    const html = lexical.get(index);
    if (html !== undefined && code.isConnected && code.textContent === text) code.innerHTML = html;
  });
}

export { colourLines };
