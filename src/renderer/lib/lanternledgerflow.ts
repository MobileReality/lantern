import type { LanternFlowStory } from '../../main/lantern';
import type { LedgerFact } from '../../shared/lantern-facts';
import { stepKey } from './lanternflow';

const FLOW_ROWS = ['steps', 'below'] as const;

function touchedSteps(flow: readonly LanternFlowStory[] | null, fact: LedgerFact | null): ReadonlySet<string> | null {
  if (!flow || !fact) return null;
  const anchored = new Set(fact.anchors.map((anchor) => anchor.path));
  const keys = new Set<string>();
  flow.forEach((story, index) => {
    for (const row of FLOW_ROWS) {
      story[row].forEach((step, at) => {
        if (step.files?.some((path) => anchored.has(path))) keys.add(stepKey(index, row, at));
      });
    }
  });
  return keys;
}

function syncTouched(host: ParentNode, keys: ReadonlySet<string> | null) {
  host.querySelector('.lt-flow-view')?.classList.toggle('lt-flow-touching', !!keys);
  host.querySelectorAll<HTMLElement>('.lt-flow-step[data-flow-key]').forEach((step) => {
    const touched = !!keys?.has(step.dataset.flowKey ?? '');
    step.classList.toggle('lt-flow-touched', touched);
    step.classList.toggle('lt-flow-dim', !!keys && !touched);
  });
}

export { syncTouched, touchedSteps };
