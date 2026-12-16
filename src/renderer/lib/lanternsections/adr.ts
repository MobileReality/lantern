import type { LanternAdr, LanternMap } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { ADR_KIND, ADR_STATUS } from '@shared/lantern-kinds';
import { esc, textHtml } from '../lanternctx';
import { citesHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './search';

const SETTLED = new Set<string>([ADR_STATUS.superseded, ADR_STATUS.deprecated]);

function statusLine(adr: LanternAdr) {
  return adr.supersededBy ? `${adr.status}, ${msg('decisions.replacedBy')} ${adr.supersededBy}` : adr.status;
}

function copyBody(adr: LanternAdr) {
  const lines = [adr.title, `${msg('decisions.status')}: ${statusLine(adr)}`, `${msg('decisions.doing')}: ${adr.doing}`, `${msg('decisions.why')}: ${adr.why}`];
  if (adr.notDoing) lines.push(`${msg('decisions.notDoing')}: ${adr.notDoing}`);
  if (adr.revisit) lines.push(`${msg('decisions.revisit')}: ${adr.revisit}`);
  if (adr.features.length) lines.push(`${msg('decisions.features')}: ${adr.features.join(', ')}`);
  const files = adr.cites.map((c) => (c.symbol ? `${c.path}#${c.symbol}` : c.path));
  if (files.length) lines.push(`${msg('decisions.files')}: ${files.join(', ')}`);
  return lines.join('\n');
}

function entryOf(data: LanternMap, adr: LanternAdr, ctx: CiteCtx): DecisionEntry {
  const key = `adr:${adr.slug}`;
  const field = (name: string, label: string, text: string) => detailRow(label, text ? textHtml(data, `adr ${adr.slug} ${name}`, text) : '');
  const replacedBy = adr.supersededBy ? `, ${msg('decisions.replacedBy')} <span class="sx-id">${esc(adr.supersededBy)}</span>` : '';
  const features = adr.features.length ? `<p class="dx-fact"><b>${msg('decisions.features')}</b> ${adr.features.map((f) => `<span class="sx-badge">${esc(f)}</span>`).join(' ')}</p>` : '';
  const files = adr.cites.length ? `<p class="dx-fact"><b>${msg('decisions.files')}</b> ${citesHtml(ctx, adr.cites)}</p>` : '';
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
        `<p class="dx-fact"><b>${msg('decisions.status')}</b> ${esc(adr.status)}${replacedBy}</p>` +
        field('doing', msg('decisions.doing'), adr.doing) +
        field('why', msg('decisions.why'), adr.why) +
        field('not-doing', msg('decisions.notDoing'), adr.notDoing) +
        field('revisit', msg('decisions.revisit'), adr.revisit) +
        features +
        files,
    }),
  };
}

function adrEntries(data: LanternMap, ctx: CiteCtx): DecisionEntry[] {
  return data.adrs.map((adr) => entryOf(data, adr, ctx));
}

export { adrEntries };
