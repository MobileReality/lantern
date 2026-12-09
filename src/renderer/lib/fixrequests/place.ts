import { hasRange } from './model';
import type { FixItem, FixPlace } from './model';

function oneLine(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function placeText(place: FixPlace) {
  if (place.kind === 'group') return `Ledger group ${place.label} (${place.grouping} grouping, id ${place.group})`;
  const say = oneLine(place.say);
  const what = { fact: 'fact', diff: 'diff of fact', drawer: 'code drawer of fact' }[place.kind];
  return `Ledger ${what} ${place.fact}${say ? `: ${say}` : ''}`;
}

function placeKey(place: FixPlace, path: string) {
  if (place.kind === 'group') return `group|${place.grouping}|${place.group}`;
  if (place.kind === 'fact') return `fact|${place.fact}`;
  return `${place.kind}|${place.fact}|${path}`;
}

function itemKey(item: FixItem) {
  return item.place ? placeKey(item.place, item.path) : null;
}

function placeWord(place: FixPlace) {
  if (place.kind === 'group') return `Group ${place.label}`;
  if (place.kind === 'fact') return `Fact ${place.fact}`;
  return place.kind === 'diff' ? 'Diff' : 'Code';
}

function placeHeading(place: FixPlace, lines: string | null) {
  if (place.kind === 'group') return `Comment on group ${place.label}`;
  if (place.kind === 'fact') return `Comment on fact ${place.fact}`;
  return `Comment on ${place.kind === 'diff' ? 'the diff' : 'the code'}${lines ? `, ${lines.toLowerCase()}` : ''}`;
}

function placeLabel(item: FixItem, lines: string | null) {
  if (!item.place) return null;
  if (!hasRange(item)) return placeWord(item.place);
  return `${placeWord(item.place)} · ${lines}`;
}

export { itemKey, placeHeading, placeKey, placeLabel, placeText };
