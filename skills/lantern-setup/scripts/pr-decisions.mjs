import { ADR_SLUG } from './adr.mjs';
import { ITEM_TOKEN } from './sections.mjs';

export const PRIMITIVE_TAG = 'primitive';
export const ADR_TAG = 'adr';
export const PRIMITIVE_USE = Object.freeze({ USED: 'used', ADDED: 'added', EXPANDED: 'expanded' });
export const ADR_ACTION = Object.freeze({ ADDED: 'added', SUPERSEDED: 'superseded' });
export const PRIMITIVE_USES = Object.values(PRIMITIVE_USE);
export const ADR_ACTIONS = Object.values(ADR_ACTION);
export const PRIMITIVE_SHAPE = `#${PRIMITIVE_TAG} <${PRIMITIVE_USES.join('|')}> <primitive id>`;
export const ADR_SHAPE = `#${ADR_TAG} <${ADR_ACTIONS.join('|')}> <adr slug>`;
export const FLAG_SEPARATOR = ':';

const refLine = (tag) => new RegExp(`^#${tag}[ \\t]+(\\S+)[ \\t]+(\\S+)[ \\t]*$`);
const PRIMITIVE_LINE = refLine(PRIMITIVE_TAG);
const ADR_LINE = refLine(ADR_TAG);

export function parsePrimitiveRef(line) {
    const match = PRIMITIVE_LINE.exec(line);
    if (!match || !PRIMITIVE_USES.includes(match[1]) || !ITEM_TOKEN.test(match[2])) return null;
    return { use: match[1], id: match[2] };
}

export function parseAdrRef(line) {
    const match = ADR_LINE.exec(line);
    if (!match || !ADR_ACTIONS.includes(match[1]) || !ADR_SLUG.test(match[2])) return null;
    return { action: match[1], slug: match[2] };
}

function splitFlag(value) {
    const cut = value.indexOf(FLAG_SEPARATOR);
    return cut === -1 ? [value, ''] : [value.slice(0, cut), value.slice(cut + 1)];
}

export function primitiveFromFlag(value) {
    const [use, id] = splitFlag(value);
    return parsePrimitiveRef(`#${PRIMITIVE_TAG} ${use} ${id}`);
}

export function adrFromFlag(value) {
    const [action, slug] = splitFlag(value);
    return parseAdrRef(`#${ADR_TAG} ${action} ${slug}`);
}

export const primitiveLine = ({ use, id }) => `#${PRIMITIVE_TAG} ${use} ${id}`;
export const adrLine = ({ action, slug }) => `#${ADR_TAG} ${action} ${slug}`;
