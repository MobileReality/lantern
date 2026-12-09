import { FACT_BLOCKS, FACT_SCOPES, TEST_ROLE } from '../../shared/lantern-facts';
import type { FactBlock, FactChange, FactDecider, FactReason, FactScope, LedgerFact } from '../../shared/lantern-facts';

type Grouping = 'block' | 'where';
type FilterKey = 'agent' | 'partial' | 'notest' | 'todo';

interface FactGroup {
  key: string;
  label: string;
  hint: string;
  facts: LedgerFact[];
}

const GROUPING_LABEL: Record<Grouping, string> = { block: 'Block', where: 'Where' };
const FILTER_KEYS: readonly FilterKey[] = ['agent', 'partial', 'notest', 'todo'];

const FILTER_LABEL: Record<FilterKey, string> = {
  agent: 'Agent decisions',
  partial: 'Partly evidenced',
  notest: 'No test',
  todo: 'To verify',
};

const FILTER_HINT: Record<FilterKey, string> = {
  agent: 'Facts the agent decided on its own, not the ticket, a convention or the framework',
  partial: 'Facts whose evidence leaves a gap: part of the behaviour is not checked',
  notest: 'Facts with no test anchored to them',
  todo: 'Facts you have not marked as verified yet',
};

const BLOCK_LABEL: Record<FactBlock, string> = {
  contract: 'Contract',
  rules: 'Rules',
  state: 'State',
  data: 'Data',
  effects: 'Effects',
  errors: 'Errors',
  config: 'Config',
  dependencies: 'Dependencies',
};

const BLOCK_HINT: Record<FactBlock, string> = {
  contract: 'What callers can rely on',
  rules: 'What the code decides',
  state: 'What it remembers',
  data: 'What it stores or reads',
  effects: 'What it changes outside itself',
  errors: 'How it fails',
  config: 'What can be set',
  dependencies: 'What it leans on',
};

const SCOPE_LABEL: Record<FactScope, string> = { app: 'App', skills: 'Skills', ci: 'CI', tests: 'Tests', tooling: 'Tooling', docs: 'Docs' };
const SCOPE_HINT: Record<FactScope, string> = {
  app: 'The product code',
  skills: 'Skills and their scripts',
  ci: 'Build and release pipelines',
  tests: 'Test code itself',
  tooling: 'Scripts and developer tools',
  docs: 'Documentation',
};

const REASON_LABEL: Record<FactReason, string> = { domain: 'Domain', decision: 'Decision', safety: 'Safety', performance: 'Performance', compat: 'Compatibility' };
const REASON_HINT: Record<FactReason, string> = {
  domain: 'Exists because the domain says so',
  decision: 'A design choice, not a requirement',
  safety: 'Protects against something going wrong',
  performance: 'There for speed or resources',
  compat: 'Keeps something old working',
};

const DECIDER_LABEL: Record<FactDecider, string> = { ticket: 'Ticket', agent: 'Agent', convention: 'Convention', framework: 'Framework' };
const CHANGE_LABEL: Record<FactChange, string> = { '+': 'New behaviour', '~': 'Changed behaviour', '-': 'Removed behaviour' };

function hasTest(fact: LedgerFact) {
  return fact.anchors.some((a) => a.role === TEST_ROLE);
}

function isFlagged(fact: LedgerFact, key: FilterKey, verified: ReadonlySet<string>) {
  if (key === 'agent') return fact.decided === 'agent';
  if (key === 'partial') return fact.partial;
  if (key === 'notest') return !hasTest(fact);
  return !verified.has(fact.id);
}

function matches(fact: LedgerFact, active: ReadonlySet<FilterKey>, verified: ReadonlySet<string>) {
  return [...active].every((key) => isFlagged(fact, key, verified));
}

function countsOf(facts: readonly LedgerFact[], verified: ReadonlySet<string>): Record<FilterKey, number> {
  const count = (key: FilterKey) => facts.filter((f) => isFlagged(f, key, verified)).length;
  return { agent: count('agent'), partial: count('partial'), notest: count('notest'), todo: count('todo') };
}

function groupsOf(facts: readonly LedgerFact[], grouping: Grouping): FactGroup[] {
  const keys: readonly string[] = grouping === 'block' ? FACT_BLOCKS : FACT_SCOPES;
  const pick = (f: LedgerFact): string => (grouping === 'block' ? f.block : f.scope);
  const label = (key: string) => (grouping === 'block' ? BLOCK_LABEL[key as FactBlock] : SCOPE_LABEL[key as FactScope]);
  const hint = (key: string) => (grouping === 'block' ? BLOCK_HINT[key as FactBlock] : SCOPE_HINT[key as FactScope]);
  return keys.flatMap((key) => {
    const own = facts.filter((f) => pick(f) === key);
    return own.length ? [{ key, label: label(key), hint: hint(key), facts: own }] : [];
  });
}

export { BLOCK_LABEL, CHANGE_LABEL, DECIDER_LABEL, FILTER_HINT, FILTER_KEYS, FILTER_LABEL, GROUPING_LABEL, REASON_HINT, REASON_LABEL, countsOf, groupsOf, hasTest, matches };
export type { FactGroup, FilterKey, Grouping };
