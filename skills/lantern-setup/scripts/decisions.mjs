#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAdrs, adrLangFile, STATUS } from './adr.mjs';
import { fail, parseArgs } from './cli-args.mjs';
import { loadFeatures, loadMap, readLang, toPosix } from './lib.mjs';
import { GROUP_KIND, IMPORTANCE, IMPORTANCE_RANK, PRIMITIVES_SECTION, PRIM_KIND, loadSections, loadSectionTexts, sectionText } from './sections.mjs';
import { loadScopedTexts, scopedText } from './texts.mjs';

export const DEFAULT_LIMIT = 12;
export const KINDS = Object.freeze({ PRIMITIVE: 'primitive', NOT_PRIMITIVE: 'notprimitive', ADR: 'adr' });
const LIVE_STATUSES = new Set([STATUS.ACCEPTED, STATUS.PROPOSED]);
const KIND_ORDER = { [KINDS.PRIMITIVE]: 0, [KINDS.NOT_PRIMITIVE]: 1, [KINDS.ADR]: 2 };
const USAGE = 'usage: decisions.mjs [--root <dir>] (--file <path> | --feature <id>)... [--limit <n>] [--json]';

const oneLine = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

function normalizePath(root, input) {
    const abs = path.resolve(root, input);
    return toPosix(path.relative(root, abs));
}

function featureOfFiles(records) {
    return new Map(records.filter((r) => r.feature).map((r) => [r.path, r.feature]));
}

function targetFeatures(files, featureIds, featureByPath) {
    const found = new Map();
    for (const id of featureIds) found.set(id, `--feature ${id}`);
    for (const file of files) {
        const feature = featureByPath.get(file);
        if (feature && !found.has(feature)) found.set(feature, `feature of ${file}`);
    }
    return found;
}

function matchReasons(cites, linkedFeatures, files, features, featureByPath) {
    const reasons = [];
    const fileSet = new Set(files);
    for (const cite of cites) {
        if (fileSet.has(cite.path)) reasons.push({ strength: 0, text: `cites ${cite.token}` });
    }
    for (const feature of linkedFeatures) {
        if (features.has(feature)) reasons.push({ strength: 1, text: `linked to feature ${feature}` });
    }
    for (const cite of cites) {
        const feature = featureByPath.get(cite.path);
        if (feature && features.has(feature) && !fileSet.has(cite.path)) {
            reasons.push({ strength: 1, text: `cites ${cite.token}, a file of feature ${feature}` });
        }
    }
    return reasons;
}

function primitiveEntries(root, primary, ctx) {
    const { sections } = loadSections(root);
    const primitives = sections.filter((s) => s.type === PRIMITIVES_SECTION);
    const texts = loadSectionTexts(root, primitives);
    const out = [];
    for (const section of primitives) {
        for (const item of section.items) {
            const reasons = matchReasons(item.cites, [], ctx.files, ctx.features, ctx.featureByPath);
            if (!reasons.length) continue;
            const key = `${item.kind} ${item.args.id}`;
            const isPrim = item.kind === PRIM_KIND;
            const importance = item.importance ?? IMPORTANCE.NORMAL;
            out.push({
                kind: isPrim ? KINDS.PRIMITIVE : KINDS.NOT_PRIMITIVE,
                id: item.args.id,
                where: section.file,
                ...(isPrim ? { importance } : {}),
                group: item.group,
                groupLabel: item.group ? oneLine(sectionText(texts, primary, section.id, `${GROUP_KIND} ${item.group}`)) || item.group : null,
                text: oneLine(sectionText(texts, primary, section.id, key)),
                replaces: isPrim ? oneLine(sectionText(texts, primary, section.id, `${key} replaces`)) : '',
                matched: reasons.map((r) => r.text),
                strength: Math.min(...reasons.map((r) => r.strength)),
                rank: isPrim ? IMPORTANCE_RANK[importance] : 0,
            });
        }
    }
    return out;
}

function adrEntries(root, primary, ctx) {
    const adrs = loadAdrs(root).filter((adr) => LIVE_STATUSES.has(adr.status));
    const texts = loadScopedTexts(root, adrs.map((a) => a.slug), adrLangFile);
    const out = [];
    for (const adr of adrs) {
        const reasons = matchReasons(adr.cites, adr.features.map((f) => f.id), ctx.files, ctx.features, ctx.featureByPath);
        if (!reasons.length) continue;
        const text = (key) => oneLine(scopedText(texts, primary, adr.slug, key));
        out.push({
            kind: KINDS.ADR,
            id: adr.slug,
            status: adr.status,
            where: adr.file,
            title: text('title'),
            doing: text('doing'),
            why: text('why'),
            notDoing: text('not-doing'),
            revisit: text('revisit'),
            matched: reasons.map((r) => r.text),
            strength: Math.min(...reasons.map((r) => r.strength)),
        });
    }
    return out;
}

export function queryDecisions(root, { files = [], featureIds = [], limit = DEFAULT_LIMIT } = {}) {
    const primary = readLang(root);
    const { records } = loadMap(root);
    const featureByPath = featureOfFiles(records);
    const normalized = files.map((f) => normalizePath(root, f));
    const features = targetFeatures(normalized, featureIds, featureByPath);
    const ctx = { files: normalized, features, featureByPath };
    const all = [...primitiveEntries(root, primary, ctx), ...adrEntries(root, primary, ctx)]
        .sort((a, b) => a.strength - b.strength || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.rank ?? 0) - (b.rank ?? 0) || a.id.localeCompare(b.id));
    const shown = all.slice(0, limit).map(({ strength, rank, ...entry }) => entry);
    return { files: normalized, features: [...features.keys()], total: all.length, omitted: all.length - shown.length, entries: shown };
}

function renderEntry(entry) {
    const lines = [];
    switch (entry.kind) {
        case KINDS.ADR:
            lines.push(`adr ${entry.id} (${entry.status}) — ${entry.where}`);
            lines.push(`  ${entry.title}`);
            lines.push(`  doing: ${entry.doing}`);
            lines.push(`  why: ${entry.why}`);
            if (entry.notDoing) lines.push(`  not doing: ${entry.notDoing}`);
            if (entry.revisit) lines.push(`  revisit when: ${entry.revisit}`);
            break;
        case KINDS.PRIMITIVE:
            lines.push(`primitive ${entry.id} — ${entry.where}`);
            lines.push(`  importance: ${entry.importance}${entry.group ? `; group: ${entry.groupLabel}` : ''}`);
            lines.push(`  use: ${entry.text}`);
            if (entry.replaces) lines.push(`  replaces: ${entry.replaces}`);
            break;
        case KINDS.NOT_PRIMITIVE:
            lines.push(`WARNING ${entry.id} — named, but not a primitive — ${entry.where}`);
            if (entry.group) lines.push(`  group: ${entry.groupLabel}`);
            lines.push(`  why not: ${entry.text}`);
            break;
    }
    lines.push(`  matched: ${entry.matched.join('; ')}`);
    return lines.join('\n');
}

export function renderDecisions(result, limit) {
    const scope = [...result.files, ...result.features.map((f) => `feature ${f}`)].join(', ');
    if (!result.entries.length) return `no primitives or ADRs cover ${scope}\n`;
    const blocks = result.entries.map(renderEntry);
    const tail = result.omitted ? [`${result.omitted} more left out (limit ${limit}, ${result.total} match); raise --limit to see them`] : [];
    return `${[`primitives and ADRs for ${scope}`, ...blocks, ...tail].join('\n\n')}\n`;
}

function main() {
    let parsed;
    try {
        parsed = parseArgs(process.argv.slice(2), {
            commands: [],
            rootArg: false,
            valueFlags: ['root', 'file', 'feature', 'limit'],
            repeatFlags: ['file', 'feature'],
            boolFlags: ['json'],
        });
    } catch (error) {
        fail(`${error.message}\n${USAGE}`);
    }
    const { flags } = parsed;
    const files = flags.file ?? [];
    const featureIds = flags.feature ?? [];
    if (!files.length && !featureIds.length) fail(USAGE);
    const limit = flags.limit === undefined ? DEFAULT_LIMIT : Number(flags.limit);
    if (!Number.isInteger(limit) || limit < 1) fail(`--limit must be a positive whole number\n${USAGE}`);
    const root = path.resolve(flags.root ?? '.');
    const { features } = loadFeatures(root);
    const unknown = featureIds.filter((id) => !features?.has(id));
    if (unknown.length) fail(`unknown feature ${unknown.join(', ')} (declared: ${features ? [...features.keys()].join(', ') : 'none'})`);
    const result = queryDecisions(root, { files, featureIds, limit });
    process.stdout.write(flags.json ? `${JSON.stringify(result, null, 2)}\n` : renderDecisions(result, limit));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
