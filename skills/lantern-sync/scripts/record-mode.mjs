#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RECORD_MODE = Object.freeze({ flow: 'flow', ledger: 'ledger', both: 'both' });
export const RECORD_MODES = Object.freeze(Object.values(RECORD_MODE));
export const DEFAULT_RECORD_MODE = RECORD_MODE.flow;
export const RECORD_MODE_KEY = 'record';
export const RECORD_MODE_ENV = 'LANTERN_RECORD_MODE';

const CONFIG_FOLDER = '.claude';
const CONFIG_FILE = 'lantern-extensions.json';

export class RecordModeError extends Error {}

export const recordModeFile = (home = os.homedir()) => path.join(home, CONFIG_FOLDER, CONFIG_FILE);

export const isRecordMode = (value) => typeof value === 'string' && RECORD_MODES.includes(value);

export function recordModeProblem(value, where) {
    if (isRecordMode(value)) return null;
    return `${where}: "${RECORD_MODE_KEY}" is ${JSON.stringify(value)}; it must be one of ${RECORD_MODES.join(', ')} (or left out for ${DEFAULT_RECORD_MODE})`;
}

function readConfig(file) {
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (cause) {
        if (cause.code === 'ENOENT') return {};
        throw new RecordModeError(`${file}: cannot read it (${cause.message})`);
    }
    let data;
    try {
        data = JSON.parse(text);
    } catch (cause) {
        throw new RecordModeError(`${file}: not valid JSON (${cause.message})`);
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new RecordModeError(`${file}: not a JSON object`);
    return data;
}

export function readRecordMode({ home = os.homedir(), env = process.env } = {}) {
    const override = env[RECORD_MODE_ENV];
    if (override !== undefined && override !== '') {
        const problem = recordModeProblem(override, RECORD_MODE_ENV);
        if (problem) throw new RecordModeError(problem);
        return override;
    }
    const file = recordModeFile(home);
    const value = readConfig(file)[RECORD_MODE_KEY];
    if (value === undefined) return DEFAULT_RECORD_MODE;
    const problem = recordModeProblem(value, file);
    if (problem) throw new RecordModeError(problem);
    return value;
}

export function recordNeeds(mode) {
    if (!isRecordMode(mode)) throw new RecordModeError(recordModeProblem(mode, 'record mode'));
    return { guide: mode !== RECORD_MODE.ledger, facts: mode !== RECORD_MODE.flow };
}

function main(argv) {
    const at = argv.indexOf('--home');
    const home = at >= 0 ? argv[at + 1] : undefined;
    if ((at >= 0 && !home) || argv.length !== (at >= 0 ? 2 : 0)) {
        process.stderr.write('usage: record-mode.mjs [--home <dir>]\n');
        return 2;
    }
    try {
        process.stdout.write(`record-mode: ${readRecordMode(home ? { home } : {})}\n`);
        return 0;
    } catch (error) {
        if (!(error instanceof RecordModeError)) throw error;
        process.stderr.write(`record-mode: ${error.message}\n`);
        return 2;
    }
}

function invokedDirectly() {
    if (!process.argv[1] || typeof import.meta.url !== 'string') return false;
    try {
        return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
    } catch {
        return false;
    }
}

if (invokedDirectly()) process.exitCode = main(process.argv.slice(2));
