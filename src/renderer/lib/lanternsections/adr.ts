import type { LanternAdr, LanternMap } from '../../../main/lantern';
import { ADR_KIND, ADR_STATUS } from '@shared/lantern-kinds';
import { esc, textHtml } from '../lanternctx';
import { citesHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './search';

const SETTLED = new Set<string>([ADR_STATUS.superseded, ADR_STATUS.deprecated]);

function statusLine(adr: LanternAdr) {
  return adr.supersededBy ? `${adr.status}, replaced by ${adr.supersededBy}` : adr.status;
}

function copyBody(adr: LanternAdr) {
  const lines = [adr.title, `Status: ${statusLine(adr)}`, `Doing: ${adr.doing}`, `Why: ${adr.why}`];
  if (adr.notDoing) lines.push(`Not doing: ${adr.notDoing}`);
  if (adr.revisit) lines.push(`Revisit when: ${adr.revisit}`);
  if (adr.features.length) lines.push(`Features: ${adr.features.join(', ')}`);
  const files = adr.cites.map((c) => (c.symbol ? `${c.path}#${c.symbol}` : c.path));
  if (files.length) lines.push(`Files: ${files.join(', ')}`);
  return lines.join('\n');
}

function entryOf(data: LanternMap, adr: LanternAdr, ctx: CiteCtx): DecisionEntry {
  const key = `adr:${adr.slug}`;
  const field = (name: string, label: string, text: string) => detailRow(label, text ? textHtml(data, `adr ${adr.slug} ${name}`, text) : '');
  const replacedBy = adr.supersededBy ? `, replaced by <span class="sx-id">${esc(adr.supersededBy)}</span>` : '';
  const features = adr.features.length ? `<p class="dx-fact"><b>Features</b> ${adr.features.map((f) => `<span class="sx-badge">${esc(f)}</span>`).join(' ')}</p>` : '';
  const files = adr.cites.length ? `<p class="dx-fact"><b>Files</b> ${citesHtml(ctx, adr.cites)}</p>` : '';
  return {
    key,
    kind: ADR_KIND,
    id: adr.slug,
    path: adr.file,
    features: adr.features,
    cites: adr.cites,
    line: adr.title,
    text: copyBody(adr),
    html: entryHtml({
      key,
      kind: ADR_KIND,
      id: adr.slug,
      badges: `<span class="sx-badge${SETTLED.has(adr.status) ? ' inferred' : ''}">${esc(adr.status)}</span>`,
      line: textHtml(data, `adr ${adr.slug} title`, adr.title),
      tip: adr.title,
      detail:
        `<p class="dx-fact"><b>Status</b> ${esc(adr.status)}${replacedBy}</p>` +
        field('doing', 'Doing', adr.doing) +
        field('why', 'Why', adr.why) +
        field('not-doing', 'Not doing', adr.notDoing) +
        field('revisit', 'Revisit when', adr.revisit) +
        features +
        files,
    }),
  };
}

function adrEntries(data: LanternMap, ctx: CiteCtx): DecisionEntry[] {
  return data.adrs.map((adr) => entryOf(data, adr, ctx));
}

export { adrEntries };
