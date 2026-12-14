import fs from 'node:fs';
import path from 'node:path';
import { LANTERN_DIR, PROJECT_DATA_NAME } from '../shared/project-data';
import { legacyDirOf, migrateLegacyDir } from './metadir-migrate';
import type { Migration } from './metadir-migrate';

const IGNORE_FILE = '.gitignore';
const IGNORE_EVERYTHING = '*\n';

interface MigrationProblem {
  projectPath: string;
  message: string;
}

const settled = new Map<string, Migration>();
const problemListeners = new Set<(problem: MigrationProblem) => void>();

function localDir(projectPath: string) {
  return path.join(projectPath, LANTERN_DIR, PROJECT_DATA_NAME);
}

function onMigrationProblem(listener: (problem: MigrationProblem) => void) {
  problemListeners.add(listener);
  return () => problemListeners.delete(listener);
}

function ensureIgnoreFile(dir: string) {
  try {
    fs.writeFileSync(path.join(dir, IGNORE_FILE), IGNORE_EVERYTHING, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

// Runs once per project per session, on the first access of any kind, so every store sees the
// same folder. A failure is reported once and never retried until the next session.
function settle(projectPath: string): Migration {
  const key = path.resolve(projectPath);
  const known = settled.get(key);
  if (known) return known;
  const outcome = migrateLegacyDir(projectPath, localDir(projectPath));
  settled.set(key, outcome);
  if (outcome.status === 'moved' || outcome.status === 'merged') {
    try {
      ensureIgnoreFile(localDir(projectPath));
    } catch {}
  }
  if (outcome.status === 'failed') for (const listener of problemListeners) listener({ projectPath, message: outcome.message });
  return outcome;
}

// Where this project's data lives right now: the new folder, or the old one for the session in
// which moving it failed, so the user keeps working with what they have.
function dataDir(projectPath: string) {
  const outcome = settle(projectPath);
  return outcome.status === 'failed' && outcome.useLegacy ? legacyDirOf(projectPath) : localDir(projectPath);
}

function ensureLocalDir(projectPath: string) {
  settle(projectPath);
  const dir = localDir(projectPath);
  fs.mkdirSync(dir, { recursive: true });
  ensureIgnoreFile(dir);
  return dir;
}

function ensureDataDir(projectPath: string) {
  const dir = dataDir(projectPath);
  if (dir === localDir(projectPath)) return ensureLocalDir(projectPath);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function readDataFile(projectPath: string, name: string) {
  return fs.readFileSync(path.join(dataDir(projectPath), name), 'utf8');
}

function writeDataFile(projectPath: string, name: string, text: string) {
  fs.writeFileSync(path.join(ensureDataDir(projectPath), name), text);
}

export { localDir, dataDir, ensureLocalDir, ensureDataDir, readDataFile, writeDataFile, onMigrationProblem };
export type { MigrationProblem };
