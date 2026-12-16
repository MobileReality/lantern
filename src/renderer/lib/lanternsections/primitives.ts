import type { LanternMap, NotPrimitiveEntry, PrimitiveEntry, PrimitivesSection } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { PRIMITIVE_KIND, PRIMITIVES_SECTION } from '@shared/lantern-kinds';
import { textHtml } from '../lanternctx';
import { citesHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './search';

function plainFiles(entry: PrimitiveEntry | NotPrimitiveEntry) {
  return entry.cites.map((c) => (c.symbol ? `${c.path}#${c.symbol}` : c.path));
}

function copyBody(entry: PrimitiveEntry | NotPrimitiveEntry, replaces: string) {
  const lines = [`${'replaces' in entry ? msg('decisions.whenToUse') : msg('decisions.whyNotPrimitive')}: ${entry.text}`];
  if (replaces) lines.push(`${msg('decisions.replaces')}: ${replaces}`);
  const files = plainFiles(entry);
  if (files.length) lines.push(`${msg('decisions.files')}: ${files.join(', ')}`);
  return lines.join('\n');
}

function entryOf(data: LanternMap, sec: PrimitivesSection, entry: PrimitiveEntry | NotPrimitiveEntry, ctx: CiteCtx): DecisionEntry {
  const primitive = 'replaces' in entry;
  const kind = primitive ? PRIMITIVE_KIND.prim : PRIMITIVE_KIND.notprim;
  const textKey = `section ${sec.id} ${kind} ${entry.id}`;
  const replaces = primitive ? entry.replaces : '';
  const detail =
    detailRow(primitive ? msg('decisions.whenToUse') : msg('decisions.whyNot'), textHtml(data, textKey, entry.text)) +
    detailRow(msg('decisions.replaces'), replaces ? textHtml(data, `${textKey} replaces`, replaces) : '') +
    (entry.cites.length ? `<p class="dx-fact"><b>${msg('decisions.files')}</b> ${citesHtml(ctx, entry.cites)}</p>` : '');
  return {
    key: `${kind}:${sec.id}:${entry.id}`,
    kind,
    id: entry.id,
    path: sec.file,
    features: [],
    cites: entry.cites,
    line: entry.text,
    text: copyBody(entry, replaces),
    html: entryHtml({
      key: `${kind}:${sec.id}:${entry.id}`,
      kind,
      id: entry.id,
      badges: `<span class="sx-badge${primitive ? '' : ' inferred'}">${primitive ? msg('decisions.primitiveBadge') : msg('decisions.notPrimitiveBadge')}</span>`,
      line: textHtml(data, textKey, entry.text),
      tip: entry.text,
      detail,
    }),
  };
}

function primitiveEntries(data: LanternMap, platform: string, ctx: CiteCtx): DecisionEntry[] {
  return data.sections
    .filter((s): s is PrimitivesSection => s.type === PRIMITIVES_SECTION && (!platform || !s.platform || s.platform === platform))
    .flatMap((sec) => [...sec.primitives, ...sec.notPrimitives].map((entry) => entryOf(data, sec, entry, ctx)));
}

export { primitiveEntries };
