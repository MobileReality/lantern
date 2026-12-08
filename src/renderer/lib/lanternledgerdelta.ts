import type { LedgerFact } from '../../shared/lantern-facts';

const NEW_BEFORE = 'Did not exist';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function paragraph(cls: string, label: string, text: string) {
  const node = el('p', cls);
  node.append(el('b', 'lt-ledger-label', label), document.createTextNode(text));
  return node;
}

function deltaEl(fact: LedgerFact) {
  const delta = el('div', 'lt-ledger-delta');
  const now = paragraph('lt-ledger-now', 'After', fact.say);
  if (fact.why) now.dataset.tip = fact.why;
  delta.append(paragraph('lt-ledger-was', 'Before', fact.was || NEW_BEFORE), el('span', 'lt-ledger-arrow', '→'), now);
  return delta;
}

export { deltaEl };
