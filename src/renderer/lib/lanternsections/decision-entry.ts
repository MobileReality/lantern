import type { LanternCite } from '@main/lantern';
import type { DecisionKind, PrimitiveImportance } from '@shared/lantern-kinds';

interface DecisionEntry {
  key: string;
  kind: DecisionKind;
  id: string;
  path: string;
  features: string[];
  cites: LanternCite[];
  line: string;
  text: string;
  importance: PrimitiveImportance | null;
  group: string | null;
  groupLabel: string;
  from?: string;
  render(withGroup: boolean): string;
}

export type { DecisionEntry };
