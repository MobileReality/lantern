export const FACTS_HEADER = 'lantern-facts 1';
export const FACTS_EXT = '.facts';
export const FACT_BLOCKS = Object.freeze(['contract', 'rules', 'state', 'data', 'effects', 'errors', 'config', 'dependencies']);
export const FACT_REASONS = Object.freeze(['domain', 'decision', 'safety', 'performance', 'compat']);
export const FACT_DECIDERS = Object.freeze(['ticket', 'agent', 'convention', 'framework']);
export const FACT_SCOPES = Object.freeze(['app', 'skills', 'ci', 'tests', 'tooling', 'docs']);
export const FACT_CHANGES = Object.freeze({ '+': 'new', '~': 'changed', '-': 'removed' });
export const CODE_ROLE = 'code';
export const FACT_ROLES = Object.freeze([CODE_ROLE, 'test', 'doc', 'context']);
export const FACT_TEXT_MAX = 400;
export const FACT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const ID_LINE = /^# \S/;
const META_LINE = /^#(\w+)\s+(.*)$/;
const ANCHOR_LINE = /^@(\w*)\s+([^#\s]+)(?:#(.+))?$/;
const TEXT_KEYS = ['say', 'why', 'gap', 'was'];
const META_KEYS = ['title', 'url', 'branch', 'base', 'head', 'purpose'];
const ANCHOR_PATH = /^[^#\s]+$/;
const QUOTED = /^"(.*)"$/;
const LANTERN_PREFIX = '.lantern/';
const FIRST_PRINTABLE = 0x20;
const DELETE = 0x7f;
const hasControlCharacter = (text) => [...text].some((char) => char.charCodeAt(0) < FIRST_PRINTABLE || char.charCodeAt(0) === DELETE);
const BOM = /^﻿/;

const emptyBlock = (where) => ({ say: '', why: '', gap: '', was: '', anchors: [], where });

function summarize(errors) {
    const [first, ...rest] = errors;
    return rest.length ? `${first} (and ${rest.length} more problem${rest.length === 1 ? '' : 's'})` : first;
}

function parseFactLine(line, where, errors) {
    const [, change = '', id = '', block = '', reason = '', decidedRaw = '', scope = '', ...flags] = line.split(/\s+/);
    const decided = decidedRaw.replace(/\?$/, '');
    if (!Object.hasOwn(FACT_CHANGES, change)) errors.push(`${where}: change must be one of + ~ -, got "${change}"`);
    if (!FACT_BLOCKS.includes(block)) errors.push(`${where}: unknown block "${block}"`);
    if (!FACT_REASONS.includes(reason)) errors.push(`${where}: unknown reason "${reason}"`);
    if (!FACT_DECIDERS.includes(decided)) errors.push(`${where}: unknown decided-by "${decidedRaw}"`);
    if (!FACT_SCOPES.includes(scope)) errors.push(`${where}: unknown scope "${scope}"`);
    return { id, change, block, reason, decided, decidedGuess: decidedRaw.endsWith('?'), scope, partial: flags.includes('partial') };
}

function checkFact(fact, where, errors) {
    if (!fact.say) errors.push(`${where}: fact ${fact.id} has no #say`);
    if (fact.partial && !fact.gap) errors.push(`${where}: partial fact ${fact.id} needs #gap`);
    if (fact.change === '~' && !fact.was) errors.push(`${where}: changed fact ${fact.id} needs #was`);
    if (!fact.anchors.some((a) => a.role === CODE_ROLE)) errors.push(`${where}: fact ${fact.id} has no code anchor`);
}

export function parseFacts(text) {
    const errors = [];
    const meta = {};
    const entries = [];
    const ceremonies = [];
    let current = null;
    text
        .replace(BOM, '')
        .split('\n')
        .forEach((raw, i) => {
            const line = raw.replace(/\r$/, '');
            const where = `line ${i + 1}`;
            if (!line.trim()) return;
            if (i === 0) {
                if (line !== FACTS_HEADER) errors.push(`${where}: first line must be "${FACTS_HEADER}"`);
                return;
            }
            if (ID_LINE.test(line) && !current) {
                meta.id = line.slice(2).trim();
                return;
            }
            if (line.startsWith('fact ')) {
                const head = parseFactLine(line, where, errors);
                if (entries.some((e) => e.head.id === head.id)) errors.push(`${where}: duplicate fact id "${head.id}"`);
                current = emptyBlock(where);
                entries.push({ head, block: current });
                return;
            }
            if (line.startsWith('ceremony ')) {
                current = emptyBlock(where);
                ceremonies.push({ id: line.slice('ceremony '.length).trim(), block: current });
                return;
            }
            const field = META_LINE.exec(line);
            if (field) {
                const [, key, value] = field;
                if (!current) meta[key] = value;
                else if (TEXT_KEYS.includes(key)) current[key] = current[key] ? `${current[key]} ${value}` : value;
                else errors.push(`${where}: unknown key #${key}`);
                return;
            }
            const anchor = ANCHOR_LINE.exec(line);
            if (anchor) {
                if (!current) errors.push(`${where}: anchor outside a fact or ceremony`);
                else current.anchors.push({ role: anchor[1] || CODE_ROLE, path: anchor[2], symbol: anchor[3] ?? null });
                return;
            }
            errors.push(`${where}: cannot read "${line}"`);
        });
    const facts = entries.map(({ head, block }) => ({ ...head, say: block.say, was: block.was, why: block.why, gap: block.gap, anchors: block.anchors, where: block.where }));
    for (const fact of facts) checkFact(fact, fact.where, errors);
    if (!facts.length && !errors.length) errors.push('the file has no facts');
    if (errors.length) return { doc: null, error: summarize(errors), errors };
    const pick = (key) => meta[key] ?? '';
    const doc = { id: meta.id ?? '', ...Object.fromEntries(META_KEYS.map((key) => [key, pick(key)])), facts };
    return { doc, error: null, errors: [], ceremonies: ceremonies.map(({ id, block }) => ({ id, say: block.say, anchors: block.anchors, where: block.where })) };
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const splitLines = (text) => text.replace(/\r\n/g, '\n').split('\n');

function occurrenceMatcher(symbol) {
    const quoted = QUOTED.exec(symbol);
    if (quoted) return (line) => line.includes(quoted[1]);
    const word = new RegExp(`(?<![\\w$-])${escapeRe(symbol)}(?![\\w$-])`);
    return (line) => word.test(line);
}

export function symbolFound(text, symbol) {
    if (symbol === null) return true;
    return splitLines(text).some(occurrenceMatcher(symbol));
}

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.py']);
const JS_IMPORT = /^\s*import\b(?!\s*[(.:?])/;
const JS_EXPORT_FROM = /^\s*export\s+(?:type\s+)?(?:\*|\{)/;
const REQUIRE_LINE = /^\s*(?:const|let|var)\s.*=\s*require\(/;
const PY_IMPORT = /^\s*(?:import\s+\S|from\s+\S+\s+import\b)/;
const STRING_AT_END = /(['"])[^'"]*\1\s*;?\s*(?:\/\/.*)?$/;
const FROM_STRING = /\bfrom\s+['"]/;
const IMPORT_SPAN_MAX = 200;
const CONTINUES_AFTER = /(?:=>|=|\|\||&&|\+|\?|,)\s*$/;
const CONTINUES_WITH = /^\s*(?:\.|\?|:|\|\||&&|\+|=>|\{|\|)/;

const IMPORT_ASSIGN = /^\s*import\s+(?:type\s+)?[\w$]+\s*=/;

function importEnd(lines, start, python) {
    const stop = Math.min(lines.length, start + IMPORT_SPAN_MAX);
    if (python) {
        const open = (lines[start].match(/\(/g) ?? []).length - (lines[start].match(/\)/g) ?? []).length;
        if (open <= 0) return start;
        for (let at = start + 1; at < stop; at++) if (lines[at].includes(')')) return at;
        return start;
    }
    if (IMPORT_ASSIGN.test(lines[start])) return start;
    for (let at = start; at < stop; at++) if (STRING_AT_END.test(lines[at]) || FROM_STRING.test(lines[at])) return at;
    return start;
}

function reExportEnd(lines, start) {
    const stop = Math.min(lines.length, start + IMPORT_SPAN_MAX);
    for (let at = start; at < stop; at++) {
        if (FROM_STRING.test(lines[at])) return at;
        if (/[};]/.test(lines[at])) return -1;
    }
    return -1;
}

export function importLineSet(text, extension = '', reExports = new Set()) {
    const lines = splitLines(text);
    const python = extension === '.py';
    const inImport = new Set();
    const mark = (from, to) => {
        for (let at = from; at <= to; at++) inImport.add(at + 1);
    };
    for (let at = 0; at < lines.length; at++) {
        if (inImport.has(at + 1)) continue;
        const line = lines[at];
        if (python ? PY_IMPORT.test(line) : JS_IMPORT.test(line)) mark(at, importEnd(lines, at, python));
        else if (!python && REQUIRE_LINE.test(line)) mark(at, at);
        else if (!python && JS_EXPORT_FROM.test(line)) {
            const end = reExportEnd(lines, at);
            if (end >= 0) {
                mark(at, end);
                for (let line = at; line <= end; line++) reExports.add(line + 1);
            }
        }
    }
    return inImport;
}

const withoutStrings = (line) =>
    line
        .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '')
        .replace(/\/\/.*$/, '');

function depthChange(line) {
    let depth = 0;
    for (const char of withoutStrings(line)) {
        if ('({['.includes(char)) depth++;
        else if (')}]'.includes(char)) depth--;
    }
    return depth;
}

const indentOf = (line) => line.length - line.trimStart().length;

const CLOSER = /^\s*(?:[)}\]>`]|\/>)/;

function stringLines(lines, python) {
    const inside = new Set();
    let delimiter = null;
    lines.forEach((line, at) => {
        if (delimiter !== null) inside.add(at);
        for (let i = 0; i < line.length; i++) {
            if (delimiter !== null) {
                if (line[i] === '\\') i++;
                else if (line.startsWith(delimiter, i)) {
                    i += delimiter.length - 1;
                    delimiter = null;
                }
                continue;
            }
            const char = line[i];
            if ((python && char === '#') || (!python && char === '/' && line[i + 1] === '/')) break;
            if (!python && char === '`') delimiter = '`';
            else if (python && (line.startsWith('"""', i) || line.startsWith("'''", i))) {
                delimiter = line.slice(i, i + 3);
                i += 2;
            } else if (char === '"' || char === "'") {
                const close = line.indexOf(char, i + 1);
                if (close < 0) break;
                i = close;
            }
        }
    });
    return inside;
}

function indentEnd(lines, start, inside) {
    const base = indentOf(lines[start]);
    let last = start;
    for (let at = start + 1; at < lines.length; at++) {
        if (inside.has(at)) {
            last = at;
            continue;
        }
        if (lines[at].trim() === '') continue;
        const indent = indentOf(lines[at]);
        if (indent > base || (indent === base && (CLOSER.test(lines[at]) || CONTINUES_WITH.test(lines[at])))) last = at;
        else break;
    }
    return last;
}

function bracketEnd(lines, start, inside) {
    let depth = 0;
    for (let at = start; at < lines.length; at++) {
        if (!inside.has(at)) depth += depthChange(lines[at]);
        if (depth > 0) continue;
        const next = lines.slice(at + 1).find((line) => line.trim() !== '');
        if (CONTINUES_AFTER.test(withoutStrings(lines[at]).trimEnd()) || (next !== undefined && CONTINUES_WITH.test(next))) continue;
        return at;
    }
    return lines.length - 1;
}

const blockEnd = (lines, start, inside) => Math.max(indentEnd(lines, start, inside), bracketEnd(lines, start, inside));

function touchesChange(lines, start, end, change, python) {
    for (let line = start + 1; line <= end + 1; line++) if (change.added.has(line)) return true;
    const last = python || !CLOSER.test(lines[end]) ? end + 1 : end;
    return change.removedAfter.some((after) => after >= start && after <= last);
}

function onlyImportChanges(text, baseText, change, extension) {
    if (change.added.size + change.removedBefore.size === 0) return false;
    const imports = importLineSet(text, extension);
    const lines = splitLines(text);
    if (![...change.added].every((line) => imports.has(line) || isNoise(lines.at(line - 1)))) return false;
    if (change.removedBefore.size === 0) return true;
    if (baseText === null) return false;
    const baseLines = splitLines(baseText);
    const baseImports = importLineSet(baseText, extension);
    return [...change.removedBefore].every((line) => baseImports.has(line) || isNoise(baseLines.at(line - 1)));
}

const isNoise = (line) => line === undefined || /^\s*(?:\/\/.*)?$/.test(line);

function withDecorators(lines, at) {
    let start = at;
    for (;;) {
        let depth = 0;
        let found = -1;
        for (let up = start - 1; up >= 0 && up >= start - IMPORT_SPAN_MAX; up--) {
            depth += depthChange(lines[up]);
            if (depth < 0) continue;
            if (/^\s*@/.test(lines[up])) found = up;
            break;
        }
        if (found < 0) return start;
        start = found;
    }
}

export function symbolTouched(text, baseText, symbol, change, extension) {
    if (baseText === null && change.removedBefore.size > 0) return true;
    if (onlyImportChanges(text, baseText, change, extension)) return true;
    const lines = splitLines(text);
    const matches = occurrenceMatcher(symbol);
    const reExports = new Set();
    const imports = importLineSet(text, extension, reExports);
    const python = extension === '.py';
    const inside = stringLines(lines, python);
    if (baseText !== null) {
        const baseLines = splitLines(baseText);
        const baseImports = importLineSet(baseText, extension);
        if ([...change.removedBefore].some((line) => matches(baseLines[line - 1] ?? '') && !baseImports.has(line))) return true;
    }
    for (let at = 0; at < lines.length; at++) {
        if (!matches(lines[at])) continue;
        if (imports.has(at + 1)) {
            if (change.added.has(at + 1) && reExports.has(at + 1)) return true;
            continue;
        }
        if (change.added.has(at + 1)) return true;
        if (touchesChange(lines, withDecorators(lines, at), blockEnd(lines, at, inside), change, python)) return true;
    }
    return false;
}

export function factsSemanticProblems(parsed, { changed, removed, readHead, readBase, changedLines = new Map() }) {
    const problems = [];
    const anchorProblems = (owner, where, anchors) => {
        for (const anchor of anchors) {
            const label = `${where}: ${owner} anchor @${anchor.role === CODE_ROLE ? '' : anchor.role} ${anchor.path}`;
            if (!FACT_ROLES.includes(anchor.role)) {
                problems.push(`${label}: unknown role "${anchor.role}" (one of ${FACT_ROLES.join(', ')}; code is written as a bare @)`);
                continue;
            }
            const inDiff = changed.has(anchor.path);
            if (anchor.role === CODE_ROLE && !inDiff) {
                problems.push(`${label}: the file is not in this pull request's diff; a code anchor points at changed code (use @context for code the change relies on)`);
                continue;
            }
            const text = readHead(anchor.path) ?? (removed.has(anchor.path) ? readBase(anchor.path) : null);
            if (text === null) {
                problems.push(`${label}: the file is neither in the diff nor in the branch`);
                continue;
            }
            if (!symbolFound(text, anchor.symbol)) {
                const removedWithIt = !removed.has(anchor.path) && changedLines.has(anchor.path) && symbolFound(readBase(anchor.path) ?? '', anchor.symbol);
                if (!removedWithIt) problems.push(`${label}: "${anchor.symbol}" does not appear in the file`);
                continue;
            }
            const change = changedLines.get(anchor.path);
            const extension = /\.[^./]+$/.exec(anchor.path)?.[0] ?? '';
            const untouched = anchor.role === CODE_ROLE && anchor.symbol !== null && change && !removed.has(anchor.path) && CODE_EXTENSIONS.has(extension) && !symbolTouched(text, readBase(anchor.path), anchor.symbol, change, extension);
            if (untouched) problems.push(`${label}: "${anchor.symbol}" is not changed: neither the line it is on nor the block that line opens is changed (an import never counts); anchor the enclosing changed function or a quoted changed line, or use @context for code the change relies on but leaves alone`);
        }
    };
    for (const fact of parsed.doc.facts) {
        if (!fact.why) problems.push(`${fact.where}: fact ${fact.id} has no #why`);
        anchorProblems(`fact ${fact.id}`, fact.where, fact.anchors);
    }
    for (const ceremony of parsed.ceremonies) {
        if (!ceremony.say) problems.push(`${ceremony.where}: ceremony ${ceremony.id} has no #say`);
        if (!ceremony.anchors.length) problems.push(`${ceremony.where}: ceremony ${ceremony.id} has no anchor`);
        anchorProblems(`ceremony ${ceremony.id}`, ceremony.where, ceremony.anchors);
    }
    const anchored = new Set([...parsed.doc.facts, ...parsed.ceremonies].flatMap((owner) => owner.anchors.map((anchor) => anchor.path)));
    for (const file of [...changed].sort()) {
        if (!file.startsWith(LANTERN_PREFIX) && ANCHOR_PATH.test(file) && !anchored.has(file)) problems.push(`${file}: changed but anchored by no fact or ceremony`);
    }
    return problems;
}

function textProblem(what, value, { required }) {
    if (value === undefined || value === null || value === '') return required ? `${what} is missing` : null;
    if (typeof value !== 'string') return `${what} must be a string`;
    if (hasControlCharacter(value)) return `${what} contains a control character (one line, no tabs)`;
    if (!value.trim()) return required ? `${what} is missing` : null;
    if (value.length > FACT_TEXT_MAX) return `${what} is ${value.length} characters; at most ${FACT_TEXT_MAX}`;
    return null;
}

function anchorLine(anchor, what, problems) {
    if (anchor === null || typeof anchor !== 'object' || Array.isArray(anchor)) {
        problems.push(`${what} must be an object {"role", "path", "symbol"}`);
        return null;
    }
    const role = anchor.role ?? CODE_ROLE;
    if (!FACT_ROLES.includes(role)) problems.push(`${what}.role is "${role}"; one of ${FACT_ROLES.join(', ')}`);
    if (typeof anchor.path !== 'string' || !ANCHOR_PATH.test(anchor.path)) problems.push(`${what}.path must be a changed or existing path with no space and no #`);
    const symbol = anchor.symbol ?? null;
    if (symbol !== null) {
        const problem = textProblem(`${what}.symbol`, symbol, { required: true });
        if (problem) problems.push(problem);
    }
    return `@${role === CODE_ROLE ? '' : role} ${anchor.path}${symbol === null ? '' : `#${symbol}`}`;
}

function anchorLines(anchors, what, problems) {
    if (!Array.isArray(anchors) || anchors.length === 0) {
        problems.push(`${what}.anchors must be a non-empty array`);
        return [];
    }
    return anchors.map((anchor, at) => anchorLine(anchor, `${what}.anchors[${at}]`, problems)).filter(Boolean);
}

function oneOf(list, value, what, problems) {
    if (!list.includes(value)) problems.push(`${what} is ${JSON.stringify(value)}; one of ${list.join(', ')}`);
}

function factLines(fact, at, problems, seen) {
    const what = `facts[${at}]`;
    if (fact === null || typeof fact !== 'object' || Array.isArray(fact)) {
        problems.push(`${what} must be an object`);
        return [];
    }
    if (typeof fact.id !== 'string' || !FACT_ID.test(fact.id)) problems.push(`${what}.id must be a short dotted id such as "drag.threshold"`);
    else if (seen.has(fact.id)) problems.push(`${what}.id "${fact.id}" is used twice`);
    else seen.add(fact.id);
    oneOf(Object.keys(FACT_CHANGES), fact.change, `${what}.change`, problems);
    oneOf(FACT_BLOCKS, fact.block, `${what}.block`, problems);
    oneOf(FACT_REASONS, fact.reason, `${what}.reason`, problems);
    oneOf(FACT_DECIDERS, fact.decided, `${what}.decided`, problems);
    oneOf(FACT_SCOPES, fact.scope, `${what}.scope`, problems);
    for (const flag of ['guess', 'partial']) if (fact[flag] !== undefined && typeof fact[flag] !== 'boolean') problems.push(`${what}.${flag} must be true or false`);
    const texts = { say: true, why: true, was: fact.change === '~', gap: fact.partial === true };
    for (const [key, required] of Object.entries(texts)) {
        const problem = textProblem(`${what}.${key}`, fact[key], { required });
        if (problem) problems.push(problem);
    }
    const anchors = anchorLines(fact.anchors, what, problems);
    if (Array.isArray(fact.anchors) && !fact.anchors.some((anchor) => (anchor?.role ?? CODE_ROLE) === CODE_ROLE)) problems.push(`${what} needs at least one code anchor (an anchor with no role, or "role": "code")`);
    const head = ['fact', fact.change, fact.id, fact.block, fact.reason, `${fact.decided}${fact.guess ? '?' : ''}`, fact.scope, ...(fact.partial ? ['partial'] : [])].join(' ');
    const lines = [head];
    for (const key of ['say', 'was', 'why', 'gap']) if (typeof fact[key] === 'string' && fact[key].trim()) lines.push(`#${key} ${fact[key].trim()}`);
    return [...lines, ...anchors];
}

function ceremonyLines(ceremony, at, problems) {
    const what = `ceremony[${at}]`;
    if (ceremony === null || typeof ceremony !== 'object' || Array.isArray(ceremony)) {
        problems.push(`${what} must be an object`);
        return [];
    }
    if (typeof ceremony.id !== 'string' || !FACT_ID.test(ceremony.id)) problems.push(`${what}.id must be a short id such as "test-paths"`);
    const problem = textProblem(`${what}.say`, ceremony.say, { required: true });
    if (problem) problems.push(problem);
    const anchors = anchorLines(ceremony.anchors, what, problems);
    return [`ceremony ${ceremony.id}`, ...(typeof ceremony.say === 'string' ? [`#say ${ceremony.say.trim()}`] : []), ...anchors];
}

export function factsText(input, meta) {
    const problems = [];
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return { text: null, problems: ['the facts file must be a JSON object {"purpose", "facts", "ceremony"}'] };
    const purpose = textProblem('purpose', input.purpose, { required: true });
    if (purpose) problems.push(purpose);
    if (!Array.isArray(input.facts) || input.facts.length === 0) problems.push('facts must be a non-empty array');
    if (input.ceremony !== undefined && !Array.isArray(input.ceremony)) problems.push('ceremony must be an array when given');
    for (const key of Object.keys(input)) if (!['purpose', 'facts', 'ceremony'].includes(key)) problems.push(`unknown key "${key}" (purpose, facts, ceremony)`);
    const seen = new Set();
    const blocks = (Array.isArray(input.facts) ? input.facts : []).map((fact, at) => factLines(fact, at, problems, seen));
    const rituals = (Array.isArray(input.ceremony) ? input.ceremony : []).map((ceremony, at) => ceremonyLines(ceremony, at, problems));
    if (problems.length) return { text: null, problems };
    const head = [FACTS_HEADER];
    if (meta.id) head.push(`# ${meta.id}`);
    for (const key of ['title', 'url', 'branch', 'base', 'head']) if (meta[key]) head.push(`#${key} ${meta[key]}`);
    head.push(`#purpose ${input.purpose.trim()}`);
    const text = `${[head.join('\n'), ...blocks.map((lines) => lines.join('\n')), ...rituals.map((lines) => lines.join('\n'))].join('\n\n')}\n`;
    return { text, problems: [] };
}
