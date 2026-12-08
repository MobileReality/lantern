import type { LedgerFact } from '../../shared/lantern-facts';

const NEW_BEFORE = 'Did not exist';

function paragraph(cls: string, label: string, text: string) {
  const node = document.createElement('p');
  node.className = cls;
  const tag = document.createElement('b');
  tag.className = 'lt-ledger-label';
  tag.textContent = label;
  node.append(tag, document.createTextNode(text));
  return node;
}

function deltaEl(fact: LedgerFact) {
  const delta = document.createElement('div');
  delta.className = 'lt-ledger-delta';
  const now = paragraph('lt-ledger-now', 'After', fact.say);
  if (fact.why) now.dataset.tip = fact.why;
  const arrow = document.createElement('span');
  arrow.className = 'lt-ledger-arrow';
  arrow.textContent = '→';
  delta.append(paragraph('lt-ledger-was', 'Before', fact.was || NEW_BEFORE), arrow, now);
  return delta;
}

export { deltaEl };
