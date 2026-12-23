import type { LanternCite, LanternMap, LanternSection } from '@main/lantern';
import { msg, msgCount } from '@shared/lang/messages';
import { isLocalId } from '@shared/local-review';
import { codeButton, esc, textHtml } from '../lanternctx';

interface SectionCtx {
  data: LanternMap;
  sec: LanternSection;
  mapped: Set<string>;
  canOpenCode?: boolean;
  from?: string;
  dropped?: boolean;
}

type CiteCtx = Pick<SectionCtx, 'mapped' | 'canOpenCode' | 'from' | 'dropped'>;

interface Renderer<S extends LanternSection> {
  label: string;
  noun: string;
  count(sec: S): number;
  body(ctx: SectionCtx, sec: S): string;
}

const SEPARATOR = '\u2002\u00b7\u2002';

function baseOf(path: string) {
  return path.slice(path.lastIndexOf('/') + 1);
}

function citeLabel(c: LanternCite) {
  return c.symbol ? `${c.path}#${c.symbol}` : c.path;
}

function isLinked(ctx: CiteCtx, c: LanternCite) {
  return c.mapped && ctx.mapped.has(c.path);
}

function selectHtml(c: LanternCite, name: string) {
  return `<button class="sx-cite" data-cite="${esc(c.path)}" data-tip="Select ${esc(citeLabel(c))} in the graph">${name}</button>`;
}

function revisionCiteHtml(ctx: CiteCtx & { from: string }, c: LanternCite, name: string) {
  if (!c.mapped) return `<span class="sx-cite unmapped" data-tip="${esc(msg('decisions.citeAbsent', { file: citeLabel(c) }))}">${name}</span>`;
  const select = ctx.mapped.has(c.path) ? selectHtml(c, name) : `<span class="sx-cite" data-tip="${esc(citeLabel(c))}">${name}</span>`;
  return `${select}${ctx.canOpenCode ? codeButton(c.path, c.symbol, msg('decisions.openRevision'), ctx.from) : ''}`;
}

function citeHtml(ctx: CiteCtx, c: LanternCite) {
  const name = `${esc(baseOf(c.path))}${c.symbol ? `<wbr><span>#${esc(c.symbol)}</span>` : ''}`;
  if (ctx.from) return revisionCiteHtml({ ...ctx, from: ctx.from }, c, name);
  if (isLinked(ctx, c)) return `${selectHtml(c, name)}${ctx.canOpenCode ? codeButton(c.path, c.symbol) : ''}`;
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
  meta: string;
  detail: string;
  kind: string;
  importance?: string | null;
  where?: string;
  quiet?: boolean;
  from?: string;
  dropped?: boolean;
}

function fromHtml(from: string, dropped: boolean) {
  const comparison = isLocalId(from);
  const key = dropped ? (comparison ? 'decisions.droppedFromComparison' : 'decisions.droppedFromPr') : comparison ? 'decisions.fromComparison' : 'decisions.fromPr';
  return `<p class="dx-sub dx-from">${esc(msg(key))}</p>`;
}

function entryHtml(e: EntryShell) {
  const meta = e.meta ? `<span class="dx-meta">${esc(e.meta)}</span>` : '';
  const where = e.where ? `<span class="dx-where">${esc(e.where)}</span>` : '';
  const level = e.importance ? ` data-dec-importance="${esc(e.importance)}"` : '';
  const quiet = e.quiet ? ' data-dec-quiet' : '';
  return (
    `<article class="dx-entry" data-dec-kind="${esc(e.kind)}"${level}${quiet}><details class="dx-fold"><summary data-tip="${esc(e.tip)}"><span class="dx-chev" aria-hidden="true"></span><span class="sx-id">${esc(e.id)}</span><span class="dx-line">${e.line}</span><span class="dx-aside">${where}${e.badges}${meta}</span></summary>` +
    `<div class="dx-detail">${e.from ? fromHtml(e.from, !!e.dropped) : ''}${e.detail}</div></details><button type="button" class="dx-copy" data-copy="${esc(e.key)}" aria-label="${esc(msg('decisions.copyAria', { id: e.id }))}" data-tip="${msg('decisions.copyTip')}">${msg('decisions.copy')}</button></article>`
  );
}

function detailRow(label: string, html: string) {
  return html ? `<p class="dx-field"><b class="dx-label">${esc(label)}</b><span class="dx-value">${html}</span></p>` : '';
}

function coversHtml(ctx: CiteCtx, cites: LanternCite[], features: string[]) {
  if (!cites.length && !features.length) return '';
  const chips = features.map((f) => `<span class="dx-chip">${esc(f)}</span>`).join('');
  return `<div class="dx-field dx-covers"><b class="dx-label">${msg('decisions.covers')}</b><span class="dx-value">${citesHtml(ctx, cites)}${chips}</span></div>`;
}

function coverageMeta(files: number, features: number) {
  return [files ? msgCount('decisions.fileCount', files) : '', features ? msgCount('decisions.featureCount', features) : ''].filter(Boolean).join(SEPARATOR);
}

export { SEPARATOR, baseOf, coversHtml, coverageMeta, detailRow, entryHtml, citeHtml, citeLabel, citesHtml, fieldText, isLinked, noteHtml };
export type { CiteCtx, Renderer, SectionCtx };
