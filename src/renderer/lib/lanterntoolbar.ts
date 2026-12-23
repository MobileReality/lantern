import PR_ICON from '@renderer/assets/icons/pull-request.svg';
import { isLocalId, prRef } from '../../shared/local-review';
import { esc } from './lanternctx';

type ViewName = 'files' | 'macro' | 'flow' | 'ledger';

interface ViewSegment {
  view: ViewName;
  label: string;
  tip: string;
  on: boolean;
  count?: number;
  pr?: boolean;
  describedBy?: string;
  after?: string;
}

const markOnTitle = (what: string) => `Showing what the ${what} touches. Hide it to see the plain Macro view.`;
const markOffTitle = (what: string) => `Show the blocks, links and outside systems the ${what} touches`;

function segmentHtml(segment: ViewSegment) {
  const count = segment.count === undefined ? '' : ` <em>${segment.count}</em>`;
  const icon = segment.pr ? `<i class="lt-seg-mark">${PR_ICON}</i>` : '';
  const disabled = segment.describedBy ? ` disabled aria-describedby="${segment.describedBy}"` : '';
  return `<button class="lt-seg${segment.pr ? ' lt-seg-pr' : ''}" data-view="${segment.view}" aria-pressed="${segment.on}" data-tip="${esc(segment.tip)}"${disabled}>${icon}${segment.label}${count}</button>${segment.after ?? ''}`;
}

function viewSwitchHtml(segments: readonly ViewSegment[], after = '') {
  return `<div class="lt-tabs-strip" role="group" aria-label="Graph view"><b>View</b><div class="lt-segs">${segments.map(segmentHtml).join('')}</div>${after}</div>`;
}

function prMarkingHtml(pr: string, on: boolean) {
  const ref = esc(prRef(pr));
  const what = isLocalId(pr) ? 'comparison' : 'pull request';
  const label = `${isLocalId(pr) ? 'Comparison' : 'Pull request'} ${ref}`;
  return `<div class="lt-prctx" role="group" aria-label="${label}"><span class="lt-prctx-id" aria-hidden="true">${PR_ICON}${ref}</span><button class="lt-prmark" data-prmark aria-pressed="${on}" data-tip="${on ? markOnTitle(what) : markOffTitle(what)}"><i class="lt-switch" aria-hidden="true"></i>Mark changes</button></div>`;
}

const besideOnTitle = (what: string) => `The Flow of this ${what} sits beside the Ledger. Hover or select a fact to light its steps.`;
const besideOffTitle = (what: string) => `Show the Flow of this ${what} beside the Ledger`;

function besideFlowHtml(on: boolean, local = false) {
  const what = local ? 'branch' : 'pull request';
  return `<button class="lt-seg lt-seg-beside" data-beside-flow aria-pressed="${on}" data-tip="${on ? besideOnTitle(what) : besideOffTitle(what)}"><i class="lt-switch" aria-hidden="true"></i>Flows</button>`;
}

interface PanelToggle {
  icon: string;
  label: string;
  kind: string;
  attrs: string;
  count?: number;
}

function panelToggleHtml({ icon, label, kind, attrs, count }: PanelToggle) {
  const tally = count === undefined ? '' : ` <em>${count}</em>`;
  return `<button class="lt-panel-toggle ${kind}" ${attrs}><i class="lt-panel-icon">${icon}</i><span>${esc(label)}${tally}</span></button>`;
}

export { besideFlowHtml, panelToggleHtml, prMarkingHtml, viewSwitchHtml };
export type { ViewName, ViewSegment };
