type Span = [start: number, end: number];

const OPENER = /[({[]\s*$|=>\s*$|:\s*$/;
const CLOSER = /^\s*[)}\]]/;
const QUOTED = /^"(.*)"$/;
const MARKDOWN = /\.md$/i;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const indentOf = (s: string) => s.search(/\S/);

function definitionLine(lines: string[], symbol: string) {
  const s = escapeRe(symbol);
  const patterns = [
    new RegExp(`^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function\\*?|class|interface|type|enum|const|let|var)\\s+${s}(?![\\w$])`),
    new RegExp(`^\\s*(?:async\\s+)?['"]?${s}['"]?\\s*[(=:]`),
    new RegExp(`(?<![\\w$-])${s}(?![\\w$-])`),
  ];
  for (const re of patterns) {
    const at = lines.findIndex((l) => re.test(l));
    if (at >= 0) return at;
  }
  return -1;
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
    if (ind === base && CLOSER.test(l) && opens) end = j;
    break;
  }
  return [start + 1, end + 1];
}

function spanAt(lines: string[], at: number, file: string): Span {
  return MARKDOWN.test(file) ? paragraphAt(lines, at) : blockAt(lines, at);
}

function symbolSpans(text: string, symbol: string | null, file: string): Span[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (symbol === null) return [[1, lines.length]];
  const quoted = QUOTED.exec(symbol);
  if (quoted) return lines.flatMap((l, at) => (l.includes(quoted[1]) ? [spanAt(lines, at, file)] : []));
  const at = definitionLine(lines, symbol);
  return at < 0 ? [] : [spanAt(lines, at, file)];
}

export { symbolSpans };
export type { Span };
