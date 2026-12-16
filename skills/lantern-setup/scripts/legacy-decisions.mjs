#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, parseArgs } from './cli-args.mjs';
import { toPosix } from './lib.mjs';
import { PRIMITIVES_SECTION, loadSections } from './sections.mjs';

export const PRIMITIVES_DOC = 'docs/primitives.md';
export const ADR_FOLDERS = Object.freeze(['docs/adr', 'docs/decisions']);
export const INSTRUCTION_FILES = Object.freeze(['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.github/copilot-instructions.md']);
const USAGE = 'usage: legacy-decisions.mjs [root] [--json]';
const MARKDOWN_PATH = /[\w./-]+\.md\b/g;
const DOCS_DIR = 'docs/';
const SKILL_DIR = 'skills';
const SKILL_FILE = 'skill.md';
const PRIMITIVES_WORD = 'primitive';

function readLines(root, rel) {
    try {
        return fs.readFileSync(path.join(root, rel), 'utf8').split(/\r?\n/);
    } catch {
        return null;
    }
}

function isFile(root, rel) {
    try {
        return fs.statSync(path.join(root, rel)).isFile();
    } catch {
        return false;
    }
}

function markdownIn(root, rel) {
    const out = [];
    const walk = (dir) => {
        let entries;
        try {
            entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            const child = `${dir}/${entry.name}`;
            if (entry.isDirectory()) walk(child);
            else if (entry.isFile() && entry.name.endsWith('.md')) out.push(child);
        }
    };
    walk(rel);
    return out.sort();
}

function isDocument(rel) {
    const segments = rel.split('/');
    const name = segments.at(-1).toLowerCase();
    const inAdrFolder = ADR_FOLDERS.some((folder) => rel.toLowerCase().startsWith(`${folder}/`));
    return rel.startsWith(DOCS_DIR) && !inAdrFolder && !segments.includes(SKILL_DIR) && name !== SKILL_FILE && name.includes(PRIMITIVES_WORD);
}

function mentions(text, needle) {
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\w/.-])(?:\\./)?${escaped}(?![\\w-]|\\.\\w)`, 'i').test(text);
}

function routedPrimitivePaths(root) {
    const found = [];
    for (const file of INSTRUCTION_FILES) {
        const lines = readLines(root, file);
        if (!lines) continue;
        lines.forEach((text, index) => {
            if (!/primitive/i.test(text)) return;
            for (const token of text.match(MARKDOWN_PATH) ?? []) {
                const rel = toPosix(path.normalize(token));
                if (!isDocument(rel) || !isFile(root, rel)) continue;
                found.push({ path: rel, from: `${file}:${index + 1}` });
            }
        });
    }
    return found;
}

function findPrimitives(root) {
    const routed = routedPrimitivePaths(root);
    const candidates = isFile(root, PRIMITIVES_DOC) ? [{ path: PRIMITIVES_DOC, from: null }, ...routed] : routed;
    const first = candidates[0];
    const hasSection = loadSections(root).sections.some((section) => section.type === PRIMITIVES_SECTION);
    return {
        path: first?.path ?? null,
        routedFrom: first?.from ?? null,
        hasSection,
        pending: Boolean(first) && !hasSection,
    };
}

function onDiskName(root, rel) {
    let dir = '';
    for (const segment of rel.split('/')) {
        let names;
        try {
            names = fs.readdirSync(path.join(root, dir));
        } catch {
            return null;
        }
        const real = names.find((name) => name === segment) ?? names.find((name) => name.toLowerCase() === segment.toLowerCase());
        if (!real) return null;
        dir = dir ? `${dir}/${real}` : real;
    }
    return dir;
}

function findAdrs(root) {
    const folders = ADR_FOLDERS.map((probe) => onDiskName(root, probe))
        .filter(Boolean)
        .map((folder) => ({ folder, files: markdownIn(root, folder) }))
        .filter((entry) => entry.files.length);
    return { folders, pending: folders.length > 0 };
}

function routeLines(root, needles) {
    const routes = [];
    for (const file of INSTRUCTION_FILES) {
        const lines = readLines(root, file);
        if (!lines) continue;
        lines.forEach((text, index) => {
            if (needles.some((needle) => mentions(text, needle))) routes.push({ file, line: index + 1, text: text.trim() });
        });
    }
    return routes;
}

export function findLegacyDecisions(root) {
    const primitives = findPrimitives(root);
    const adrs = findAdrs(root);
    const needles = [...(primitives.pending ? [primitives.path] : []), ...adrs.folders.map((entry) => entry.folder)];
    return { primitives, adrs, routes: routeLines(root, needles) };
}

export function renderLegacyDecisions(result) {
    const { primitives, adrs, routes } = result;
    if (!primitives.pending && !adrs.pending) return 'nothing to migrate: no docs/primitives.md or ADR folder outside the map';
    const lines = [];
    if (primitives.pending) {
        const via = primitives.routedFrom ? ` (routed from ${primitives.routedFrom})` : '';
        lines.push(`primitives: ${primitives.path}${via}: import with lantern-primitives`);
    }
    for (const { folder, files } of adrs.folders) lines.push(`adr: ${folder} (${files.length} file${files.length === 1 ? '' : 's'}): import with lantern-adr`);
    for (const route of routes) lines.push(`route: ${route.file}:${route.line}: ${route.text}`);
    return lines.join('\n');
}

function main() {
    const { root, flags } = parseArgs(process.argv.slice(2), { commands: [], boolFlags: ['json'] });
    if (!fs.existsSync(path.join(root, '.lantern', 'map'))) fail(`no .lantern/map in ${root}: nothing to import into\n${USAGE}`);
    const result = findLegacyDecisions(root);
    process.stdout.write(`${flags.json ? JSON.stringify(result) : renderLegacyDecisions(result)}\n`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
