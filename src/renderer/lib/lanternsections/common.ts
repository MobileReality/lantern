import type { LanternCite, LanternMap, LanternSection } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { codeButton, esc, textHtml } from '../lanternctx';

interface SectionCtx {
  data: LanternMap;
  sec: LanternSection;
  mapped: Set<string>;
  canOpenCode?: boolean;
}

type CiteCtx = Pick<SectionCtx, 'mapped' | 'canOpenCode'>;

interface Renderer<S extends LanternSection> {
  label: string;
  noun: string;
  count(sec: S): number;
  body(ctx: SectionCtx, sec: S): string;
}

function baseOf(path: string) {
  return path.slice(path.lastIndexOf('/') + 1);
}

function citeLabel(c: LanternCite) {
  return c.symbol ? `${c.path}#${c.symbol}` : c.path;
}

function isLinked(ctx: CiteCtx, c: LanternCite) {
  return c.mapped && ctx.mapped.has(c.path);
}

function citeHtml(ctx: CiteCtx, c: LanternCite) {
  const name = `${esc(baseOf(c.path))}${c.symbol ? `<wbr><span>#${esc(c.symbol)}</span>` : ''}`;
  if (isLinked(ctx, c)) return `<button class="sx-cite" data-cite="${esc(c.path)}" data-tip="Select ${esc(citeLabel(c))} in the graph">${name}</button>${ctx.canOpenCode ? codeButton(c.path, c.symbol) : ''}`;
  return `<span class="sx-cite unmapped" data-tip="${esc(citeLabel(c))} is not a mapped file">${name}</span>`;
}

function citesHtml(ctx: CiteCtx, cites: LanternCite[]) {
  return cites.length ? `<span class="sx-cites">${cites.map((c) => citeHtml(ctx, c)).join('')}</span>` : '';
}

function fieldText(ctx: SectionCtx, key: string, text: string) {
  return textHtml(ctx.data, `section ${ctx.sec.id} ${key}`, text);
}

function noteHtml(ctx: SectionCtx, key: string, text: string, tag = 'span') {
  return text ? `<${tag} class="sx-note">${fieldText(ctx, key, text)}</${tag}>` : '';
}

interface EntryShell {
  key: string;
  id: string;
  badges: string;
  line: string;
  tip: string;
  detail: string;
  kind: string;
}

function entryHtml(e: EntryShell) {
  return (
    `<article class="dx-entry" data-dec-kind="${esc(e.kind)}"><details class="dx-fold"><summary data-tip="${esc(e.tip)}"><span class="sx-id">${esc(e.id)}</span>${e.badges}<span class="dx-line">${e.line}</span></summary>` +
    `<div class="dx-detail">${e.detail}</div></details><button type="button" class="dx-copy" data-copy="${esc(e.key)}" data-tip="${msg('decisions.copyTip')}">${msg('decisions.copy')}</button></article>`
  );
}

function detailRow(label: string, html: string) {
  return html ? `<p class="dx-fact"><b>${esc(label)}</b> ${html}</p>` : '';
}

export { baseOf, detailRow, entryHtml, citeHtml, citeLabel, citesHtml, fieldText, isLinked, noteHtml };
export type { CiteCtx, Renderer, SectionCtx };
