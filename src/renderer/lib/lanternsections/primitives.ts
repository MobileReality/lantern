import type { LanternMap, NotPrimitiveEntry, PrimitiveEntry, PrimitivesSection } from '../../../main/lantern';
import { textHtml } from '../lanternctx';
import { citesHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './search';

function plainFiles(entry: PrimitiveEntry | NotPrimitiveEntry) {
  return entry.cites.map((c) => (c.symbol ? `${c.path}#${c.symbol}` : c.path));
}

function copyBody(entry: PrimitiveEntry | NotPrimitiveEntry, replaces: string) {
  const lines = [`${'replaces' in entry ? 'When to use' : 'Why it is not a primitive'}: ${entry.text}`];
  if (replaces) lines.push(`Replaces: ${replaces}`);
  const files = plainFiles(entry);
  if (files.length) lines.push(`Files: ${files.join(', ')}`);
  return lines.join('\n');
}

function entryOf(data: LanternMap, sec: PrimitivesSection, entry: PrimitiveEntry | NotPrimitiveEntry, ctx: CiteCtx): DecisionEntry {
  const primitive = 'replaces' in entry;
  const textKey = `section ${sec.id} ${primitive ? 'prim' : 'notprim'} ${entry.id}`;
  const replaces = primitive ? entry.replaces : '';
  const detail =
    detailRow(primitive ? 'When to use' : 'Why not', textHtml(data, textKey, entry.text)) +
    detailRow('Replaces', replaces ? textHtml(data, `${textKey} replaces`, replaces) : '') +
    (entry.cites.length ? `<p class="dx-fact"><b>Files</b> ${citesHtml(ctx, entry.cites)}</p>` : '');
  return {
    key: `${primitive ? 'prim' : 'notprim'}:${sec.id}:${entry.id}`,
    kind: primitive ? 'prim' : 'notprim',
    id: entry.id,
    path: sec.file,
    features: [],
    cites: entry.cites,
    text: copyBody(entry, replaces),
    html: entryHtml({
      key: `${primitive ? 'prim' : 'notprim'}:${sec.id}:${entry.id}`,
      kind: primitive ? 'prim' : 'notprim',
      id: entry.id,
      badges: `<span class="sx-badge${primitive ? '' : ' inferred'}">${primitive ? 'primitive' : 'not a primitive'}</span>`,
      line: textHtml(data, textKey, entry.text),
      tip: entry.text,
      detail,
    }),
  };
}

function primitiveEntries(data: LanternMap, platform: string, ctx: CiteCtx): DecisionEntry[] {
  return data.sections
    .filter((s): s is PrimitivesSection => s.type === 'primitives' && (!platform || !s.platform || s.platform === platform))
    .flatMap((sec) => [...sec.primitives, ...sec.notPrimitives].map((entry) => entryOf(data, sec, entry, ctx)));
}

export { primitiveEntries };
