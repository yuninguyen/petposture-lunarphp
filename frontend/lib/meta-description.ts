import { stripHtml } from './text';

export const META_DESCRIPTION_MAX_LENGTH = 160;

const NAMED_ENTITIES = new Map<string, string>([
    ['amp', '&'],
    ['nbsp', ' '],
    ['quot', '"'],
    ['apos', "'"],
    ['lt', '<'],
    ['gt', '>'],
]);

/** Matches one entity: a named one, a decimal numeric one (&#039;) or a hex numeric one (&#x27;). */
const ENTITY_PATTERN = /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z]+));/g;

/** The character for an entity, or the entity text itself when it is not a valid code point. */
function decodeEntity(entity: string, decimal?: string, hex?: string, name?: string): string {
    if (name !== undefined) return NAMED_ENTITIES.get(name) ?? entity;

    const codePoint = decimal !== undefined ? parseInt(decimal, 10) : parseInt(hex ?? '', 16);
    const isSurrogate = codePoint >= 0xd800 && codePoint <= 0xdfff;
    if (!Number.isSafeInteger(codePoint) || codePoint < 1 || codePoint > 0x10ffff || isSurrogate) return entity;

    return String.fromCodePoint(codePoint);
}

/**
 * Turns admin-entered text into a meta description: the rich-text editor saves
 * HTML, which must not reach a <meta> tag, and search results cut the text off
 * at roughly this length anyway, so cut it ourselves on a word boundary.
 */
export function toMetaDescription(
    value: string | null | undefined,
    maxLength = META_DESCRIPTION_MAX_LENGTH,
): string | null {
    const plain = stripHtml(value ?? '')
        .replace(ENTITY_PATTERN, (entity, decimal, hex, name) => decodeEntity(entity, decimal, hex, name))
        .replace(/\s+/g, ' ')
        .trim();

    if (!plain) return null;
    if (plain.length <= maxLength) return plain;

    const head = plain.slice(0, maxLength - 1);
    const lastSpace = head.lastIndexOf(' ');

    return `${(lastSpace > maxLength / 2 ? head.slice(0, lastSpace) : head).trimEnd()}…`;
}

/** First candidate with real text wins; the fallback is used as-is. */
export function firstMetaDescription(
    candidates: (string | null | undefined)[],
    fallback: string,
): string {
    for (const candidate of candidates) {
        const description = toMetaDescription(candidate);
        if (description) return description;
    }

    return fallback;
}
