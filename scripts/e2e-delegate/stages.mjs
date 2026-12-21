export const STAGE = Object.freeze({
  MAP_BUILD: 'map build',
  ORCHESTRATOR: 'orchestrator brief',
  DELEGATE_BEFORE: 'delegate before coding',
  DELEGATE_RESULT: 'delegate result',
  REVIEWER: 'reviewer',
  PR_RECORD: 'PR record',
  MAP_AFTER: 'map after',
});

export const STAGES = Object.freeze(Object.values(STAGE));
export const NO_EVIDENCE = 'no evidence';

const NONE = '-';
const COLUMNS = ['stage', 'read', 'used', 'updated', 'result'];

export function stageRow(stage, { read = [], used = [], updated = [], check = null } = {}) {
  const ok = check?.ok === true;
  return { stage, read: [...read], used: [...used], updated: [...updated], ok, check: check?.name ?? null, reason: check ? check.reason : NO_EVIDENCE };
}

export function emptyStages(reason = NO_EVIDENCE) {
  return STAGES.map((stage) => ({ stage, read: [], used: [], updated: [], ok: false, check: null, reason }));
}

const cell = (ids) => (ids.length ? ids.join(', ') : NONE);

export function renderStages(name, stages) {
  const rows = stages.map((s) => [s.stage, cell(s.read), cell(s.used), cell(s.updated), s.ok ? 'PASS' : 'FAIL']);
  const widths = COLUMNS.map((title, i) => Math.max(title.length, ...rows.map((row) => row[i].length)));
  const line = (row) => row.map((value, i) => value.padEnd(widths[i])).join('  ').trimEnd();
  const failures = stages.filter((s) => !s.ok).map((s) => `  ${s.stage}: ${s.reason}`);
  return [`stage table: ${name}`, line(COLUMNS), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line), ...(failures.length ? ['failed stages:', ...failures] : [])].join('\n');
}
