const PRIMITIVES_SECTION = 'primitives';

const PRIMITIVE_KIND = { prim: 'prim', notprim: 'notprim' } as const;

const ADR_KIND = 'adr';

const DECISION_KIND = { ...PRIMITIVE_KIND, adr: ADR_KIND } as const;

const ADR_STATUS = { proposed: 'proposed', accepted: 'accepted', deprecated: 'deprecated', superseded: 'superseded' } as const;

const ADR_STATUSES = Object.values(ADR_STATUS);

const ADR_DIR = '.lantern/adr';
const SECTIONS_DIR = '.lantern/sections';

type LanternAdrStatus = (typeof ADR_STATUS)[keyof typeof ADR_STATUS];
type DecisionKind = (typeof DECISION_KIND)[keyof typeof DECISION_KIND];

export { ADR_DIR, ADR_KIND, ADR_STATUS, ADR_STATUSES, DECISION_KIND, PRIMITIVE_KIND, PRIMITIVES_SECTION, SECTIONS_DIR };
export type { DecisionKind, LanternAdrStatus };
