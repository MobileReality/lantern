import type { LanternAdr, LanternMap } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { ADR_KIND } from '@shared/lantern-kinds';
import { esc, textHtml } from '../lanternctx';
import { SEPARATOR, coverageMeta, coversHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './search';

function statusChip(adr: LanternAdr) {
  return `<span class="dx-status" data-status="${esc(adr.status)}" data-tip="${esc(msg(`decisions.statusTip.${adr.status}`))}">${esc(adr.status)}</span>`;
}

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
  const sub = [`<span class="sx-id">${esc(adr.slug)}</span>`, msg('decisions.opened', { date: adr.opened }), adr.supersededBy ? `${msg('decisions.replacedBy')} <span class="sx-id">${esc(adr.supersededBy)}</span>` : ''].filter(Boolean).join(SEPARATOR);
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
      badges: statusChip(adr),
      line: textHtml(data, `adr ${adr.slug} title`, adr.title),
      tip: adr.title,
      meta: coverageMeta(adr.cites.length, adr.features.length),
      detail:
        `<p class="dx-sub">${sub}</p>` +
        field('doing', msg('decisions.doing'), adr.doing) +
        field('why', msg('decisions.why'), adr.why) +
        field('not-doing', msg('decisions.notDoing'), adr.notDoing) +
        field('revisit', msg('decisions.revisit'), adr.revisit) +
        coversHtml(ctx, adr.cites, adr.features),
    }),
  };
}

function adrEntries(data: LanternMap, ctx: CiteCtx): DecisionEntry[] {
  return data.adrs.map((adr) => entryOf(data, adr, ctx));
}

export { adrEntries };
