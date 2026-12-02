import type { LanternGuideCrucial, LanternPr, LanternRelation } from '@main/lantern';

type CrucialPartStatus = 'new' | 'changed' | 'unchanged';

interface CrucialPart {
  path: string;
  symbol: string;
  label: string;
  status: CrucialPartStatus;
  line: number;
  fn: string | null;
  fnLine: number;
  color: number;
}

interface CrucialUser {
  path: string;
  symbols: string[];
  label: string;
}

interface CrucialModel {
  path: string;
  why: string;
  shown: CrucialPart[];
  rest: number;
  users: CrucialUser[];
}

interface CrucialModelInput {
  pr: Pick<LanternPr, 'files'>;
  crucial: LanternGuideCrucial;
  relations: readonly LanternRelation[];
  incoming: readonly LanternRelation[];
  text: string;
  diff: string;
}

const COLOR_COUNT = 6;
const FUNCTION_LINE = /^(\s*)(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>)/;
const OPEN_LIST = /^\s*(?:import|export)\b[^{]*\{[^}]*$/;
const NON_CALL_LINE = /^\s*(?:import\b|export\s+(?:type\s+)?\{|(?:export\s+)?type\s+[A-Za-z_$][\w$]*\s*[=<]|(?:export\s+)?interface\s)/;

function addedLines(diff: string) {
  const added = new Set<number>();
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
    if (row.startsWith('+')) added.add(line++);
    else if (row.startsWith(' ')) line++;
  }
  return added;
}

function callLine(lines: readonly string[], symbol: string) {
  const call = new RegExp(`(^|[^\\w$.])${symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
  let inList = false;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    if (inList) {
      if (text.includes('}')) inList = false;
      continue;
    }
    if (NON_CALL_LINE.test(text)) {
      if (OPEN_LIST.test(text)) inList = true;
      continue;
    }
    if (call.test(text)) return i + 1;
  }
  return 0;
}

function enclosingFunction(lines: readonly string[], line: number) {
  if (line < 1) return null;
  let ceiling = lines[line - 1].search(/\S/);
  for (let i = line - 2; i >= 0 && ceiling > 0; i--) {
    if (lines[i].trim() === '') continue;
    const indent = lines[i].search(/\S/);
    if (indent >= ceiling) continue;
    const m = FUNCTION_LINE.exec(lines[i]);
    if (m) return { name: `${m[2] ?? m[3]}()`, line: i + 1 };
    ceiling = indent;
  }
  return null;
}

function statusOf(kinds: ReadonlyMap<string, string>, path: string): CrucialPartStatus {
  if (!kinds.has(path)) return 'unchanged';
  return kinds.get(path) === 'added' ? 'new' : 'changed';
}

function usersOf(path: string, incoming: readonly LanternRelation[]) {
  const byUser = new Map<string, CrucialUser>();
  for (const r of incoming) {
    if (r.from === path) continue;
    const user = byUser.get(r.from) ?? { path: r.from, symbols: [], label: r.label };
    if (r.symbol && !user.symbols.includes(r.symbol)) user.symbols.push(r.symbol);
    byUser.set(r.from, user);
  }
  return [...byUser.values()];
}

function crucialModelOf({ pr, crucial, relations, incoming, text, diff }: CrucialModelInput): CrucialModel {
  const kinds = new Map(pr.files.map((f) => [f.path, f.kind]));
  const lines = text.split('\n');
  const added = addedLines(diff);
  const all = relations
    .filter((r) => r.from === crucial.path && r.to && r.symbol && r.arrow !== '<')
    .map((r) => {
      const path = r.to as string;
      const symbol = r.symbol as string;
      const line = callLine(lines, symbol);
      const fn = enclosingFunction(lines, line);
      const part: CrucialPart = { path, symbol, label: r.label, status: statusOf(kinds, path), line, fn: fn?.name ?? null, fnLine: fn?.line ?? line, color: 0 };
      return part;
    });
  const shown = all.filter((p) => p.status !== 'unchanged' || (p.line > 0 && added.has(p.line)));
  shown.sort((a, b) => a.fnLine - b.fnLine || a.line - b.line);
  shown.forEach((p, i) => {
    p.color = (i % COLOR_COUNT) + 1;
  });
  return { path: crucial.path, why: crucial.why, shown, rest: all.length - shown.length, users: usersOf(crucial.path, incoming) };
}

export { addedLines, callLine, crucialModelOf, enclosingFunction };
export type { CrucialModel, CrucialModelInput, CrucialPart, CrucialPartStatus, CrucialUser };
