import { git } from './lantern-git';
import type { PrMerge, PrRevisions } from './lantern-pr-revisions';

interface FileRange {
  before: string | null;
  branch: string;
}

async function touchedBy(root: string, merge: PrMerge, rel: string) {
  const res = await git(root, ['--literal-pathspecs', 'diff', '--quiet', '--no-ext-diff', '--no-renames', merge.before, merge.branch, '--', rel]);
  return res.code === 1;
}

async function fileRange(root: string, revisions: PrRevisions, rel: string): Promise<FileRange> {
  const own = { before: revisions.before, branch: revisions.branch };
  if (!revisions.merges) return own;
  const touching: PrMerge[] = [];
  for (const merge of revisions.merges) if (await touchedBy(root, merge, rel)) touching.push(merge);
  if (!touching.length) return own;
  return { before: touching[0].before, branch: touching[touching.length - 1].branch };
}

export { fileRange };
export type { FileRange };
