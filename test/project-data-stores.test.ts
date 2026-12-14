import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lanternStamp } from '../src/main/lantern-stamp';
import { commitFile, git, write } from './helpers/git-repo';

let project: string;

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'ccm-stores-'));
  git(project, ['init', '-q', '-b', 'main']);
  commitFile(project, 'src/app.ts', 'export const a = 1;\n', 'init');
  write(project, 'src/app.ts', 'export const a = 2;\n');
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

describe('lantern stamp', () => {
  it('does not move when only the project-local data changes', async () => {
    write(project, '.lantern/map/src.lantern', 'lantern 1');
    const before = await lanternStamp(project);
    write(project, '.lantern/.project/review.json', '{}');
    write(project, '.lantern/.project/notes/a.md', 'A');
    expect(await lanternStamp(project)).toBe(before);
    write(project, '.lantern/map/src.lantern', 'lantern 1 changed');
    expect(await lanternStamp(project)).not.toBe(before);
  });
});
