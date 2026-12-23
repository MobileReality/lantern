const PRIMITIVES_SECTION = 'primitives';

const PRIMITIVE_KIND = { prim: 'prim', notprim: 'notprim' } as const;

const PRIMITIVE_GROUP_KIND = 'group';
const PRIMITIVE_GROUP_PREFIX = 'in:';

const PRIMITIVE_IMPORTANCE = { core: 'core', normal: 'normal', niche: 'niche' } as const;

const PRIMITIVE_IMPORTANCE_WORDS = [PRIMITIVE_IMPORTANCE.core, PRIMITIVE_IMPORTANCE.niche] as const;

const ADR_KIND = 'adr';

const ADR_STATUS = { proposed: 'proposed', accepted: 'accepted', deprecated: 'deprecated', superseded: 'superseded' } as const;

const ADR_STATUSES = Object.values(ADR_STATUS);

const PRIMITIVE_REF_TAG = 'primitive';
const ADR_REF_TAG = 'adr';

const PRIMITIVE_USE = { used: 'used', added: 'added', expanded: 'expanded' } as const;

const ADR_ACTION = { added: 'added', superseded: 'superseded' } as const;

const PRIMITIVE_ID = /^[A-Za-z0-9_$][\w$.:-]*$/;
const ADR_SLUG = /^[a-z][a-z0-9-]*$/;

const ADR_DIR = '.lantern/adr';
const SECTIONS_DIR = '.lantern/sections';

type LanternAdrStatus = (typeof ADR_STATUS)[keyof typeof ADR_STATUS];
type DecisionKind = (typeof PRIMITIVE_KIND)[keyof typeof PRIMITIVE_KIND] | typeof ADR_KIND;
type PrimitiveUse = (typeof PRIMITIVE_USE)[keyof typeof PRIMITIVE_USE];
type AdrAction = (typeof ADR_ACTION)[keyof typeof ADR_ACTION];
type PrimitiveImportance = (typeof PRIMITIVE_IMPORTANCE)[keyof typeof PRIMITIVE_IMPORTANCE];

export {
  ADR_ACTION,
  ADR_DIR,
  ADR_KIND,
  ADR_REF_TAG,
  ADR_SLUG,
  ADR_STATUS,
  ADR_STATUSES,
  PRIMITIVE_GROUP_KIND,
  PRIMITIVE_GROUP_PREFIX,
  PRIMITIVE_ID,
  PRIMITIVE_IMPORTANCE,
  PRIMITIVE_IMPORTANCE_WORDS,
  PRIMITIVE_KIND,
  PRIMITIVE_REF_TAG,
  PRIMITIVE_USE,
  PRIMITIVES_SECTION,
  SECTIONS_DIR,
};
export type { AdrAction, DecisionKind, LanternAdrStatus, PrimitiveImportance, PrimitiveUse };
