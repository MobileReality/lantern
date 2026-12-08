import PR_ICON from '@renderer/assets/icons/pull-request.svg';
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
}

const MARK_ON_TITLE = 'Showing what the pull request touches. Hide it to see the plain Macro view.';
const MARK_OFF_TITLE = 'Show the blocks, links and outside systems the pull request touches';

function segmentHtml(segment: ViewSegment) {
  const count = segment.count === undefined ? '' : ` <em>${segment.count}</em>`;
  const icon = segment.pr ? `<i class="lt-seg-mark">${PR_ICON}</i>` : '';
  const disabled = segment.describedBy ? ` disabled aria-describedby="${segment.describedBy}"` : '';
  return `<button class="lt-seg${segment.pr ? ' lt-seg-pr' : ''}" data-view="${segment.view}" aria-pressed="${segment.on}" data-tip="${esc(segment.tip)}"${disabled}>${icon}${segment.label}${count}</button>`;
}

function viewSwitchHtml(segments: readonly ViewSegment[], after = '') {
  return `<div class="lt-tabs-strip" role="group" aria-label="Graph view"><b>View</b><div class="lt-segs">${segments.map(segmentHtml).join('')}</div>${after}</div>`;
}

function prMarkingHtml(pr: string, on: boolean) {
  const label = `Pull request #${esc(pr)}`;
  return `<div class="lt-prctx" role="group" aria-label="${label}"><span class="lt-prctx-id" aria-hidden="true">${PR_ICON}#${esc(pr)}</span><button class="lt-prmark" data-prmark aria-pressed="${on}" data-tip="${on ? MARK_ON_TITLE : MARK_OFF_TITLE}"><i class="lt-switch" aria-hidden="true"></i>Mark changes</button></div>`;
}

const BESIDE_ON_TITLE = 'The Flow of this pull request sits beside the Ledger. Hover or select a fact to light its steps.';
const BESIDE_OFF_TITLE = 'Show the Flow of this pull request beside the Ledger';

function besideFlowHtml(on: boolean) {
  return `<div class="lt-prctx lt-beside" role="group" aria-label="Ledger"><button class="lt-prmark" data-beside-flow aria-pressed="${on}" data-tip="${on ? BESIDE_ON_TITLE : BESIDE_OFF_TITLE}"><i class="lt-switch" aria-hidden="true"></i>Flow beside</button></div>`;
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
