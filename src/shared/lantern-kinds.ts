const PRIMITIVES_SECTION = 'primitives';

const PRIMITIVE_KIND = { prim: 'prim', notprim: 'notprim' } as const;

const ADR_KIND = 'adr';

const DECISION_KIND = { ...PRIMITIVE_KIND, adr: ADR_KIND } as const;

const ADR_STATUS = { proposed: 'proposed', accepted: 'accepted', deprecated: 'deprecated', superseded: 'superseded' } as const;

const ADR_STATUSES = Object.values(ADR_STATUS);

const PRIMITIVE_REF_TAG = 'primitive';
const ADR_REF_TAG = 'adr';

const PRIMITIVE_USE = { used: 'used', added: 'added', expanded: 'expanded' } as const;

const ADR_ACTION = { added: 'added', superseded: 'superseded' } as const;

const ADR_DIR = '.lantern/adr';
const SECTIONS_DIR = '.lantern/sections';

type LanternAdrStatus = (typeof ADR_STATUS)[keyof typeof ADR_STATUS];
type DecisionKind = (typeof DECISION_KIND)[keyof typeof DECISION_KIND];
type PrimitiveUse = (typeof PRIMITIVE_USE)[keyof typeof PRIMITIVE_USE];
type AdrAction = (typeof ADR_ACTION)[keyof typeof ADR_ACTION];

export { ADR_ACTION, ADR_DIR, ADR_KIND, ADR_REF_TAG, ADR_STATUS, ADR_STATUSES, DECISION_KIND, PRIMITIVE_KIND, PRIMITIVE_REF_TAG, PRIMITIVE_USE, PRIMITIVES_SECTION, SECTIONS_DIR };
export type { AdrAction, DecisionKind, LanternAdrStatus, PrimitiveUse };
