import fs from 'node:fs';
import path from 'node:path';
import { mapInBatches } from './lantern-batch';
import { git } from './lantern-git';
import { parseLangFile } from './lantern-texts';
import type { LangTables } from './lantern-texts';

const LANG_DIR = '.lantern/lang';
const GIT_PARALLEL = 6;

interface TextTree {
  list(dir: string): Promise<string[]>;
  read(file: string): Promise<string>;
  parallel?: number;
}

function diskTree(root: string): TextTree {
  return {
    list: async (dir) => (await fs.promises.readdir(path.join(root, dir), { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name),
    read: (file) => fs.promises.readFile(path.join(root, file), 'utf8'),
  };
}

async function showAt(root: string, revision: string, file: string): Promise<string | null> {
  const res = await git(root, ['show', `${revision}:./${file}`]);
  return res.ok ? res.stdout : null;
}

async function pathsAt(root: string, revision: string, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const res = await git(root, ['--literal-pathspecs', 'ls-tree', '-r', '--name-only', '-z', revision, '--', ...paths]);
  return res.ok ? res.stdout.split('\0').filter(Boolean) : [];
}

async function revisionTree(root: string, revision: string, dirs: string[]): Promise<TextTree> {
  const files = await pathsAt(root, revision, dirs);
  return {
    parallel: GIT_PARALLEL,
    list: async (dir) => files.filter((file) => path.posix.dirname(file) === dir).map((file) => path.posix.basename(file)),
    read: async (file) => {
      const text = await showAt(root, revision, file);
      if (text === null) throw new Error('cannot be read at the pull request revision');
      return text;
    },
  };
}

async function tablesAt(root: string, revision: string, code: string, files: string[], warnings: string[]): Promise<LangTables> {
  const tables: LangTables = new Map();
  const loaded = await mapInBatches(
    files,
    async (file) => {
      const rel = `${LANG_DIR}/${code}/${file}`;
      const text = await showAt(root, revision, rel);
      return { file, parsed: text === null ? null : parseLangFile(text, `origin/${rel}`) };
    },
    GIT_PARALLEL,
  );
  for (const { file, parsed } of loaded) {
    if (!parsed) continue;
    tables.set(file, parsed.table);
    warnings.push(...parsed.warnings);
  }
  return tables;
}

export { GIT_PARALLEL, diskTree, pathsAt, revisionTree, showAt, tablesAt };
export type { TextTree };
