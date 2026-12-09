#!/usr/bin/env node
//
// "In full" is a Read of .claude/skills/<name>/SKILL.md with no limit and no offset above 1, or a
// Bash cat of it not piped into head/tail/sed/grep/awk. head, tail, sed, grep, awk, a Read with a
// limit or offset are partial. A full read at any point beats an earlier partial one.

import { readFileSync, realpathSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { readIsFull, readSkill, segmentEvents } from './lint-skill-reads.mjs';
import { parseRoleArgs, ROLE, roleRequirements } from './required-skills.mjs';
import { configuredSkillLinkerPath } from './skill-linker.mjs';
import { splitPipeline } from './split-command.mjs';

const RULES_PATH = /(?:^|\/)lantern-sync\/record\/([a-z]+)\.md$/;
const SYNC_SCRIPT = /(?:^|\/)lantern-sync\/scripts\/sync\.mjs$/;
const STATUS_MODE_LINE = /^record-mode: (flow|ledger|both)\s*$/m;
const FULL_READERS = new Set(['cat']);
const PARTIAL_READERS = new Set(['head', 'tail', 'sed', 'grep', 'awk', 'less', 'bat']);
const TRUNCATING_CONSUMERS = new Set(['head', 'tail', 'sed', 'grep', 'awk']);

function rulesEventsOfCommand(command) {
    const segments = splitPipeline(command);
    const events = [];
    segments.forEach((segment, i) => {
        const [program, ...rest] = segment.words;
        if (program === 'node' && rest.some((w) => SYNC_SCRIPT.test(w))) events.push({ kind: 'sync' });
        if (!FULL_READERS.has(program) && !PARTIAL_READERS.has(program)) return;
        const next = segments[i + 1];
        const truncated = next?.afterPipe && TRUNCATING_CONSUMERS.has(next.words[0]);
        for (const word of rest) {
            const m = RULES_PATH.exec(word);
            if (m) events.push({ kind: 'rules', mode: m[1], full: FULL_READERS.has(program) && !truncated });
        }
    });
    return events;
}

function collectEvents(text, linker) {
    const events = [];
    text.split('\n').forEach((raw, idx) => {
        if (!raw.includes('tool_use')) return;
        let entry;
        try {
            entry = JSON.parse(raw);
        } catch {
            return;
        }
        const content = entry?.message?.content;
        if (!Array.isArray(content)) return;
        for (const block of content) {
            if (block?.type !== 'tool_use') continue;
            const line = idx + 1;
            if (block.name === 'Bash' && typeof block.input?.command === 'string') {
                for (const ev of segmentEvents(block.input.command, linker)) events.push({ ...ev, line });
                for (const ev of rulesEventsOfCommand(block.input.command)) events.push({ ...ev, line });
            }
            const name = readSkill(block);
            if (name) events.push({ kind: 'read', name, full: readIsFull(block), line });
            const rules = block.name === 'Read' && typeof block.input?.file_path === 'string' ? RULES_PATH.exec(block.input.file_path) : null;
            if (rules) events.push({ kind: 'rules', mode: rules[1], full: readIsFull(block), line });
        }
    });
    return events;
}

function resultText(block) {
    if (typeof block.content === 'string') return block.content;
    if (!Array.isArray(block.content)) return '';
    return block.content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n');
}

function isStatusCall(block) {
    if (block?.type !== 'tool_use' || block.name !== 'Bash' || typeof block.input?.command !== 'string' || typeof block.id !== 'string') return false;
    return splitPipeline(block.input.command).some(({ words: [program, ...rest] }) => program === 'node' && rest.some((w) => SYNC_SCRIPT.test(w)) && rest.includes('status'));
}

export function statusRecordMode(text) {
    const statusCalls = new Set();
    let mode = null;
    for (const raw of text.split('\n')) {
        if (!raw.includes('tool_use')) continue;
        let entry;
        try {
            entry = JSON.parse(raw);
        } catch {
            continue;
        }
        const content = entry?.message?.content;
        if (!Array.isArray(content)) continue;
        for (const block of content) {
            if (isStatusCall(block)) statusCalls.add(block.id);
            else if (block?.type === 'tool_result' && statusCalls.has(block.tool_use_id)) mode = STATUS_MODE_LINE.exec(resultText(block))?.[1] ?? mode;
        }
    }
    return mode;
}

function unreadFindings(events, names) {
    const fullReads = new Set(events.filter((e) => e.kind === 'read' && e.full).map((e) => e.name));
    const lastPartial = new Map();
    for (const e of events) if (e.kind === 'read' && !e.full) lastPartial.set(e.name, e.line);
    const findings = [];
    for (const name of names) {
        if (fullReads.has(name)) continue;
        if (lastPartial.has(name)) findings.push({ line: lastPartial.get(name), rule: 'skill-partly-read', skill: name });
        else findings.push({ line: 1, rule: 'skill-not-read', skill: name });
    }
    return findings;
}

export function skillReadFindings(text, names, linker) {
    return unreadFindings(collectEvents(text, linker), names);
}

function rulesFindings(events, recordMode, printed) {
    if (!recordMode || !events.some((e) => e.kind === 'sync')) return [];
    let mode = printed;
    if (!mode) {
        try {
            mode = recordMode();
        } catch (error) {
            return [{ line: 1, rule: 'record-mode-invalid', skill: error.message }];
        }
    }
    const reads = events.filter((e) => e.kind === 'rules');
    const findings = reads.filter((e) => e.mode !== mode).map((e) => ({ line: e.line, rule: 'record-rules-wrong-mode', skill: `record/${e.mode}.md` }));
    const own = reads.filter((e) => e.mode === mode);
    if (own.some((e) => e.full)) return findings;
    if (own.length) return [...findings, { line: own[own.length - 1].line, rule: 'record-rules-partly-read', skill: `record/${mode}.md` }];
    return [...findings, { line: 1, rule: 'record-rules-not-read', skill: `record/${mode}.md` }];
}

export function checkText(text, { required, linker, recordMode = null }) {
    const events = collectEvents(text, linker);
    const printed = statusRecordMode(text);
    const linked = new Set(events.filter((e) => e.kind === 'link').map((e) => e.name));

    const extraLinked = [...linked].filter((name) => !required.includes(name));
    const findings = [...unreadFindings(events, [...required, ...extraLinked]), ...rulesFindings(events, recordMode, printed)];
    return { required, findings, recordMode: printed };
}

function transcriptFiles(target, agentId) {
    if (!statSync(target).isDirectory()) return [target];
    const files = [];
    for (const name of readdirSync(target).sort()) {
        const full = join(target, name);
        if (statSync(full).isDirectory()) files.push(...transcriptFiles(full, agentId));
        else if (name.endsWith('.jsonl') && (!agentId || basename(name) === `agent-${agentId}.jsonl`)) files.push(full);
    }
    return files;
}

export function checkPaths(targets, { agentId, required, linker, recordMode = null }) {
    const findings = [];
    const recordModes = [];
    let transcripts = 0;
    for (const target of targets) {
        for (const file of transcriptFiles(target, agentId)) {
            transcripts++;
            const checked = checkText(readFileSync(file, 'utf8'), { required, linker, recordMode });
            if (checked.recordMode) recordModes.push(checked.recordMode);
            for (const f of checked.findings) findings.push({ file, ...f });
        }
    }
    return { transcripts, findingCount: findings.length, findings, recordMode: recordModes.at(-1) ?? null };
}

async function recordModeReader(options) {
    if (options.role !== ROLE.delegate) return null;
    const { readRecordMode } = await import('../../lantern-sync/scripts/record-mode.mjs');
    return () => readRecordMode({ home: options.home });
}

async function main(argv) {
    let json = false;
    let agentId;
    const remaining = [];
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--json') json = true;
        else if (argv[i] === '--agent-id') agentId = argv[++i];
        else remaining.push(argv[i]);
    }
    const options = parseRoleArgs(remaining);
    if (!options || options.rest.length === 0 || (agentId === undefined && argv.includes('--agent-id'))) {
        console.error('usage: check-skill-use.mjs [--json] [--agent-id <id>] [--role delegate|orchestrator|reviewer] [--plan] [--host <host skill>] [--home <dir>] [--project <dir>] <transcript.jsonl | directory> [...]');
        return 2;
    }
    const { required, warnings } = roleRequirements(options.role, options);
    let result;
    try {
        result = checkPaths(options.rest, { agentId, required, linker: configuredSkillLinkerPath({ home: options.home }), recordMode: await recordModeReader(options) });
    } catch (err) {
        console.error(`check-skill-use: ${err.message}`);
        return 2;
    }
    if (json) console.log(JSON.stringify({ ...result, warnings }, null, 2));
    else {
        for (const text of warnings) console.log(`warning: ${text}`);
        for (const f of result.findings) console.log(`${f.file}:${f.line} ${f.rule} ${f.skill}`);
        if (result.recordMode) console.log(`record-mode: ${result.recordMode} (printed by the run's own sync.mjs status)`);
        console.log(`${result.findingCount} skill-use finding(s) in ${result.transcripts} transcript(s)`);
    }
    return result.findingCount > 0 ? 1 : 0;
}

const invoked = process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
if (invoked) process.exitCode = await main(process.argv.slice(2));
