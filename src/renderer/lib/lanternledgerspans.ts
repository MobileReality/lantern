type Span = [start: number, end: number];

interface SymbolHit {
  spans: Span[];
  defined: boolean;
}

const OPENER = /[({[]\s*$|=>\s*$|:\s*$/;
const CLOSER = /^\s*[)}\]]/;
const QUOTED = /^"(.*)"$/;
const MARKDOWN = /\.md$/i;
const MODIFIERS = '(?:(?:public|private|protected|static|readonly|override|abstract|async|declare|get|set)\\s+)*';
const IMPORT_START = /^\s*(?:import\b|from\s+\S+\s+import\b)/;
const IMPORT_END = /(?:\bfrom\s+|^\s*import\s+)['"][^'"]+['"]|require\(/;
const REEXPORT = /^\s*export\b.*\bfrom\s+['"]/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const indentOf = (s: string) => s.search(/\S/);

function wordIn(symbol: string) {
  return new RegExp(`(?<![\\w$-])${escapeRe(symbol)}(?![\\w$-])`);
}

function definitionLines(lines: string[], symbol: string) {
  const s = escapeRe(symbol);
  const keyword = new RegExp(`^\\s*(?:export\\s+)?(?:pub\\s+)?(?:default\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(?:const\\s+enum|function\\*?|class|interface|type|enum|namespace|const|let|var|def|fn|func|fun|struct|trait|impl|mod)\\s+${s}(?![\\w$-])|^\\s*func\\s*\\([^)]*\\)\\s*${s}\\s*\\(`);
  const member = new RegExp(`^\\s*${MODIFIERS}(?:\\*\\s*)?['"]?${s}['"]?\\s*(?:[(=:<]|[?!]:)`);
  const found = (re: RegExp) => lines.flatMap((l, at) => (re.test(l) ? [at] : []));
  const keywords = found(keyword);
  if (keywords.length) return keywords;
  const bareCall = new RegExp(`^\\s*${s}\\s*\\(.*\\)\\s*;?\\s*$`);
  return lines.flatMap((l, at) => (member.test(l) && !bareCall.test(l) ? [at] : []));
}

function importLines(lines: string[]) {
  const inside = new Set<number>();
  let open = false;
  lines.forEach((line, at) => {
    if (open) {
      inside.add(at);
      open = !IMPORT_END.test(line) && line.trim() !== '' && !/^\s*\)\s*$/.test(line);
      return;
    }
    if (REEXPORT.test(line)) inside.add(at);
    if (!IMPORT_START.test(line)) return;
    inside.add(at);
    open = !IMPORT_END.test(line) && /[{(,]\s*$/.test(line);
  });
  return inside;
}

function paragraphAt(lines: string[], at: number): Span {
  let a = at;
  let b = at;
  while (a > 0 && lines[a - 1].trim()) a--;
  while (b < lines.length - 1 && lines[b + 1].trim()) b++;
  return [a + 1, b + 1];
}

function blockAt(lines: string[], at: number): Span {
  let start = at;
  const prev = lines[at - 1];
  if (at > 0 && prev && /,\s*$/.test(lines[at]) && /[({[]\s*$/.test(prev) && indentOf(prev) < indentOf(lines[at])) start = at - 1;
  const base = indentOf(lines[start]);
  let end = start;
  const opens = OPENER.test(lines[start]) || OPENER.test(lines[at]);
  for (let j = start + 1; j < lines.length; j++) {
    const l = lines[j];
    if (!l.trim()) continue;
    const ind = indentOf(l);
    if (ind > base) {
      end = j;
      continue;
    }
    if (ind === base && CLOSER.test(l) && opens) {
      end = j;
      if (OPENER.test(l)) continue;
    }
    break;
  }
  return [start + 1, end + 1];
}

function spanAt(lines: string[], at: number, file: string): Span {
  return MARKDOWN.test(file) ? paragraphAt(lines, at) : blockAt(lines, at);
}

function overlaps([a, b]: Span, changed: ReadonlySet<number>) {
  for (let line = a; line <= b; line++) if (changed.has(line)) return true;
  return false;
}

function distinct(spans: Span[]) {
  return spans.filter(([a, b], i) => spans.findIndex(([x, y]) => x === a && y === b) === i);
}

function definedSpan(lines: string[], defs: number[], file: string, changed: ReadonlySet<number> | undefined): Span {
  const all = defs.map((at) => spanAt(lines, at, file));
  return (changed && all.find((span) => overlaps(span, changed))) || all[0];
}

function usedSpans(lines: string[], symbol: string, file: string, changed: ReadonlySet<number> | undefined): Span[] {
  const word = wordIn(symbol);
  const imports = importLines(lines);
  const used = lines.flatMap((l, at) => (word.test(l) ? [at] : []));
  const spansOf = (list: number[]) => distinct(list.map((at) => spanAt(lines, at, file)));
  const hit = (list: number[]) => {
    const changedHere = changed ? list.filter((at) => changed.has(at + 1)) : [];
    return changedHere.length ? spansOf(changedHere) : spansOf(list.slice(0, 1));
  };
  const code = used.filter((at) => !imports.has(at));
  if (code.length) return hit(code);
  return hit(used);
}

function symbolHit(text: string, symbol: string | null, file: string, changed?: ReadonlySet<number>): SymbolHit {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (symbol === null) return { spans: [[1, lines.length]], defined: true };
  const quoted = QUOTED.exec(symbol);
  if (quoted) return { spans: lines.flatMap((l, at) => (l.includes(quoted[1]) ? [spanAt(lines, at, file)] : [])), defined: false };
  const defs = definitionLines(lines, symbol);
  if (defs.length) return { spans: [definedSpan(lines, defs, file, changed)], defined: true };
  return { spans: usedSpans(lines, symbol, file, changed), defined: false };
}

function symbolSpans(text: string, symbol: string | null, file: string, changed?: ReadonlySet<number>): Span[] {
  return symbolHit(text, symbol, file, changed).spans;
}

export { symbolHit, symbolSpans };
export type { Span, SymbolHit };
