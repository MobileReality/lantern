const FACT_BLOCKS = ['contract', 'rules', 'state', 'data', 'effects', 'errors', 'config', 'dependencies'] as const;
const FACT_REASONS = ['domain', 'decision', 'safety', 'performance', 'compat'] as const;
const FACT_DECIDERS = ['ticket', 'agent', 'convention', 'framework'] as const;
const FACT_SCOPES = ['app', 'skills', 'ci', 'tests', 'tooling', 'docs'] as const;
const FACT_CHANGES = { '+': 'new', '~': 'changed', '-': 'removed' } as const;

type FactBlock = (typeof FACT_BLOCKS)[number];
type FactReason = (typeof FACT_REASONS)[number];
type FactDecider = (typeof FACT_DECIDERS)[number];
type FactScope = (typeof FACT_SCOPES)[number];
type FactChange = keyof typeof FACT_CHANGES;

interface LedgerAnchor {
  role: string;
  path: string;
  symbol: string | null;
}

interface LedgerFact {
  id: string;
  change: FactChange;
  block: FactBlock;
  reason: FactReason;
  decided: FactDecider;
  decidedGuess: boolean;
  scope: FactScope;
  partial: boolean;
  say: string;
  was: string;
  why: string;
  gap: string;
  anchors: LedgerAnchor[];
}

interface LedgerDoc {
  id: string;
  title: string;
  url: string;
  branch: string;
  base: string;
  head: string;
  purpose: string;
  facts: LedgerFact[];
}

type LedgerRead = { present: false } | { present: true; ok: true; doc: LedgerDoc } | { present: true; ok: false; error: string };

const CODE_ROLE = 'code';
const TEST_ROLE = 'test';

export { CODE_ROLE, FACT_BLOCKS, FACT_CHANGES, FACT_DECIDERS, FACT_REASONS, FACT_SCOPES, TEST_ROLE };
export type { FactBlock, FactChange, FactDecider, FactReason, FactScope, LedgerAnchor, LedgerDoc, LedgerFact, LedgerRead };
