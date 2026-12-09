import { CODE_ROLE, FACT_BLOCKS, FACT_CHANGES, FACT_DECIDERS, FACT_REASONS, FACT_SCOPES } from '../shared/lantern-facts';
import type { FactBlock, FactChange, FactDecider, FactReason, FactScope, LedgerAnchor, LedgerDoc, LedgerFact } from '../shared/lantern-facts';

const FACTS_HEADER = 'lantern-facts 1';
const ID_LINE = /^# \S/;
const META_LINE = /^#(\w+)\s+(.*)$/;
const ANCHOR_LINE = /^@(\w*)\s+([^#\s]+)(?:#(.+))?$/;
const TEXT_KEYS = ['say', 'why', 'gap', 'was'] as const;
const META_KEYS = ['title', 'url', 'branch', 'base', 'head', 'purpose'] as const;
const BOM = /^﻿/;

type TextKey = (typeof TEXT_KEYS)[number];
type FactHead = Omit<LedgerFact, TextKey | 'anchors'>;
type FactsParse = { doc: LedgerDoc; error: null } | { doc: null; error: string };

interface Block {
  say: string;
  why: string;
  gap: string;
  was: string;
  anchors: LedgerAnchor[];
  where: string;
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

function emptyBlock(where: string): Block {
  return { say: '', why: '', gap: '', was: '', anchors: [], where };
}

function summarize(errors: string[]) {
  const [first, ...rest] = errors;
  return rest.length ? `${first} (and ${rest.length} more problem${rest.length === 1 ? '' : 's'})` : first;
}

function parseFactLine(line: string, where: string, errors: string[]): FactHead {
  const [, change = '', id = '', block = '', reason = '', decidedRaw = '', scope = '', ...flags] = line.split(/\s+/);
  const decided = decidedRaw.replace(/\?$/, '');
  if (!Object.hasOwn(FACT_CHANGES, change)) errors.push(`${where}: change must be one of + ~ -, got "${change}"`);
  if (!isOneOf(FACT_BLOCKS, block)) errors.push(`${where}: unknown block "${block}"`);
  if (!isOneOf(FACT_REASONS, reason)) errors.push(`${where}: unknown reason "${reason}"`);
  if (!isOneOf(FACT_DECIDERS, decided)) errors.push(`${where}: unknown decided-by "${decidedRaw}"`);
  if (!isOneOf(FACT_SCOPES, scope)) errors.push(`${where}: unknown scope "${scope}"`);
  return {
    id,
    change: change as FactChange,
    block: block as FactBlock,
    reason: reason as FactReason,
    decided: decided as FactDecider,
    decidedGuess: decidedRaw.endsWith('?'),
    scope: scope as FactScope,
    partial: flags.includes('partial'),
  };
}

function checkFact(fact: LedgerFact, where: string, errors: string[]) {
  if (!fact.say) errors.push(`${where}: fact ${fact.id} has no #say`);
  if (fact.partial && !fact.gap) errors.push(`${where}: partial fact ${fact.id} needs #gap`);
  if (fact.change === '~' && !fact.was) errors.push(`${where}: changed fact ${fact.id} needs #was`);
  if (!fact.anchors.some((a) => a.role === CODE_ROLE)) errors.push(`${where}: fact ${fact.id} has no code anchor`);
}

function appendText(block: Block, key: TextKey, value: string) {
  block[key] = block[key] ? `${block[key]} ${value}` : value;
}

function parseFacts(text: string): FactsParse {
  const errors: string[] = [];
  const meta: Record<string, string> = {};
  const entries: { head: FactHead; block: Block }[] = [];
  let current: Block | null = null;
  text
    .replace(BOM, '')
    .split('\n')
    .forEach((raw, i) => {
      const line = raw.replace(/\r$/, '');
      const where = `line ${i + 1}`;
      if (!line.trim()) return;
      if (i === 0) {
        if (line !== FACTS_HEADER) errors.push(`${where}: first line must be "${FACTS_HEADER}"`);
        return;
      }
      if (ID_LINE.test(line) && !current) {
        meta.id = line.slice(2).trim();
        return;
      }
      if (line.startsWith('fact ')) {
        const head = parseFactLine(line, where, errors);
        if (entries.some((e) => e.head.id === head.id)) errors.push(`${where}: duplicate fact id "${head.id}"`);
        current = emptyBlock(where);
        entries.push({ head, block: current });
        return;
      }
      if (line.startsWith('ceremony ')) {
        current = emptyBlock(where);
        return;
      }
      const field = META_LINE.exec(line);
      if (field) {
        const [, key, value] = field;
        if (!current) meta[key] = value;
        else if (isOneOf(TEXT_KEYS, key)) appendText(current, key, value);
        else errors.push(`${where}: unknown key #${key}`);
        return;
      }
      const anchor = ANCHOR_LINE.exec(line);
      if (anchor) {
        if (!current) errors.push(`${where}: anchor outside a fact or ceremony`);
        else current.anchors.push({ role: anchor[1] || CODE_ROLE, path: anchor[2], symbol: anchor[3] ?? null });
        return;
      }
      errors.push(`${where}: cannot read "${line}"`);
    });
  const facts = entries.map(({ head, block }): LedgerFact => ({ ...head, say: block.say, was: block.was, why: block.why, gap: block.gap, anchors: block.anchors }));
  entries.forEach(({ block }, at) => {
    checkFact(facts[at], block.where, errors);
  });
  if (!facts.length && !errors.length) errors.push('the file has no facts');
  if (errors.length) return { doc: null, error: summarize(errors) };
  const pick = (key: (typeof META_KEYS)[number]) => meta[key] ?? '';
  const doc: LedgerDoc = { id: meta.id ?? '', title: pick('title'), url: pick('url'), branch: pick('branch'), base: pick('base'), head: pick('head'), purpose: pick('purpose'), facts };
  return { doc, error: null };
}

export { FACTS_HEADER, parseFacts };
export type { FactsParse };
