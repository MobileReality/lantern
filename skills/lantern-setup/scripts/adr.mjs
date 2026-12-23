import fs from 'node:fs';
import path from 'node:path';
import { checkCite, parseCite } from './sections.mjs';
import { LANG_DIR, isAdrLangFile, listLangs, loadScopedTexts, scopedText } from './texts.mjs';

export const ADR_DIR = '.lantern/adr';
export const ADR_HEADER = 'lantern-adr 1';
export const ADR_EXT = '.adr';
export const ADR_SLUG = /^[a-z][a-z0-9-]*$/;
export const STATUS = Object.freeze({ PROPOSED: 'proposed', ACCEPTED: 'accepted', DEPRECATED: 'deprecated', SUPERSEDED: 'superseded' });
export const STATUSES = Object.values(STATUS);
const ADR_LANG_SUBDIR = 'adr';
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const REQUIRED_KEYS = ['title', 'doing', 'why'];
const OPTIONAL_KEYS = ['not-doing', 'revisit'];

export function adrLangFile(slug, code) {
    return `${LANG_DIR}/${code}/${ADR_LANG_SUBDIR}/${slug}.json`;
}

export function listAdrFiles(root) {
    const dir = path.join(path.resolve(root), ADR_DIR);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(ADR_EXT))
        .map((e) => e.name)
        .sort();
}

function isRealDate(value) {
    const match = DATE.exec(value);
    if (!match) return false;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parseStatus(rest, where, errors) {
    const [status, target, ...extra] = rest.split(/\s+/).filter(Boolean);
    if (!STATUSES.includes(status)) {
        errors.push(`${where}: status "${status ?? ''}" must be one of ${STATUSES.join(', ')}`);
        return null;
    }
    if (status === STATUS.SUPERSEDED) {
        if (!target || extra.length) errors.push(`${where}: "#status superseded" takes the slug of the ADR that replaces it`);
        return { status, supersededBy: target ?? null };
    }
    if (target) errors.push(`${where}: only "superseded" takes a slug after the status`);
    return { status, supersededBy: null };
}

export function parseAdr(text, file) {
    const slug = path.basename(file, ADR_EXT);
    const errors = [];
    const adr = { slug, file, opened: null, status: null, supersededBy: null, features: [], cites: [], errors };
    if (!ADR_SLUG.test(slug)) errors.push(`${file}: ADR name "${slug}" must be lowercase kebab-case with no number in front`);
    let sawHeader = false;
    let sawTitle = false;
    let seenOpened = false;
    text.split(/\r?\n/).forEach((line, index) => {
        const where = `${file}:${index + 1}`;
        if (!line.trim()) return;
        if (!sawHeader) {
            if (line.trim() !== ADR_HEADER) errors.push(`${where}: first line must be "${ADR_HEADER}"`);
            sawHeader = true;
            return;
        }
        const tokens = line.trim().split(/\s+/);
        if (!sawTitle) {
            sawTitle = true;
            if (line.trim() !== `# ${slug}`) errors.push(`${where}: second line must be "# ${slug}", the file name`);
            return;
        }
        const [head, ...rest] = tokens;
        if (head === '#opened') {
            if (seenOpened) errors.push(`${where}: second #opened line`);
            seenOpened = true;
            if (rest.length !== 1 || !isRealDate(rest[0])) errors.push(`${where}: "#opened" takes a date, YYYY-MM-DD`);
            else adr.opened = rest[0];
        } else if (head === '#status') {
            if (adr.statusWhere !== undefined) errors.push(`${where}: second #status line`);
            const parsed = parseStatus(rest.join(' '), where, errors);
            if (parsed) Object.assign(adr, parsed);
            adr.statusWhere = where;
        } else if (head === 'feature') {
            if (rest.length !== 1) errors.push(`${where}: "feature" takes one feature id`);
            else adr.features.push({ id: rest[0], where });
        } else if (head === 'file') {
            if (rest.length !== 1) errors.push(`${where}: "file" takes one <path[#symbol]>`);
            else adr.cites.push({ ...parseCite(rest[0]), where });
        } else {
            errors.push(`${where}: "${head}" is not a line of an ADR (#opened, #status, feature, file)`);
        }
    });
    if (!sawHeader) errors.push(`${file}: empty ADR file`);
    else if (!sawTitle) errors.push(`${file}: no "# ${slug}" line`);
    if (sawHeader && !seenOpened) errors.push(`${file}: no #opened line`);
    if (sawHeader && adr.statusWhere === undefined) errors.push(`${file}: no #status line`);
    return adr;
}

export function loadAdrs(root) {
    const adrs = [];
    for (const name of listAdrFiles(root)) {
        const file = `${ADR_DIR}/${name}`;
        adrs.push(parseAdr(fs.readFileSync(path.join(root, file), 'utf8'), file));
    }
    return adrs;
}

function checkLinks(adr, adrs, features, byPath, readContent, errors) {
    if (adr.status === STATUS.SUPERSEDED && adr.supersededBy) {
        if (adr.supersededBy === adr.slug) errors.push(`${adr.statusWhere}: an ADR cannot supersede itself`);
        else if (!adrs.some((other) => other.slug === adr.supersededBy)) {
            errors.push(`${adr.statusWhere}: superseded by "${adr.supersededBy}", which is not an ADR in ${ADR_DIR}`);
        }
    }
    for (const feature of adr.features) {
        if (!features) errors.push(`${feature.where}: feature "${feature.id}" but .lantern/features does not exist`);
        else if (!features.has(feature.id)) errors.push(`${feature.where}: unknown feature "${feature.id}" (declared: ${[...features.keys()].join(', ') || 'none'})`);
    }
    for (const cite of adr.cites) checkCite(cite, cite.where, byPath, readContent, errors);
}

function checkTexts(adr, texts, primary, errors, warnings) {
    const slots = [...REQUIRED_KEYS.map((key) => ({ key, required: true })), ...OPTIONAL_KEYS.map((key) => ({ key, required: false }))];
    const valid = new Set(slots.map((s) => s.key));
    for (const [code, files] of texts) {
        const parsed = files.get(adr.slug);
        if (!parsed) continue;
        if (parsed.error) {
            (code === primary ? errors : warnings).push(parsed.error);
            continue;
        }
        for (const key of Object.keys(parsed.text)) {
            if (!valid.has(key) || (code !== primary && !scopedText(texts, primary, adr.slug, key))) warnings.push(`orphan key: ${parsed.file}: "${key}"`);
        }
    }
    for (const slot of slots) {
        if (slot.required && !scopedText(texts, primary, adr.slug, slot.key)) {
            errors.push(`${adr.file}: no ${primary} text for "${slot.key}" (write it in ${adrLangFile(adr.slug, primary)})`);
        }
    }
    const wanted = slots.filter((s) => scopedText(texts, primary, adr.slug, s.key));
    return [...texts.keys()]
        .filter((code) => code !== primary)
        .map((code) => `${code} ${wanted.filter((s) => scopedText(texts, code, adr.slug, s.key)).length}/${wanted.length}`);
}

function orphanFiles(root, adrs, warnings) {
    const known = new Set(adrs.map((a) => a.slug));
    for (const code of listLangs(root)) {
        const dir = path.join(path.resolve(root), LANG_DIR, code, ADR_LANG_SUBDIR);
        if (!fs.existsSync(dir)) continue;
        for (const name of fs.readdirSync(dir)) {
            if (name.endsWith('.json') && isAdrLangFile(`${LANG_DIR}/${code}/${ADR_LANG_SUBDIR}/${name}`, code) && !known.has(name.slice(0, -'.json'.length))) warnings.push(`orphan file: ${LANG_DIR}/${code}/${ADR_LANG_SUBDIR}/${name} (no ${ADR_DIR}/${name.slice(0, -'.json'.length)}${ADR_EXT})`);
        }
    }
}

export function checkAdrs(root, features, byPath, readContent, primary) {
    const adrs = loadAdrs(root);
    const result = { adrs, errors: [], warnings: [], summary: [] };
    if (!adrs.length) return result;
    const texts = loadScopedTexts(root, adrs.map((a) => a.slug), adrLangFile);
    for (const adr of adrs) {
        const errors = [...adr.errors];
        checkLinks(adr, adrs, features, byPath, readContent, errors);
        const coverage = checkTexts(adr, texts, primary, errors, result.warnings);
        const langs = coverage.length ? `; texts ${coverage.join(', ')}` : '';
        const status = errors.length ? `FAIL ${errors.length}` : 'OK';
        result.summary.push(`adr ${adr.slug} (${adr.status ?? '?'}): features ${adr.features.length}, files ${adr.cites.length}${langs} — ${status}`);
        result.errors.push(...errors);
    }
    orphanFiles(root, adrs, result.warnings);
    return result;
}
