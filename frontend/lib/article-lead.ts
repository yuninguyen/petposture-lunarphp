// The article drop-cap targets the first paragraph, but some articles open with disclosure
// notes. Mark those notes and hand the drop-cap to the first real paragraph after them.
// Runs on sanitized HTML; only attributes are added, never text.
const LEADING_PARAGRAPH = /\s*<p>([\s\S]*?)<\/p>/y;
const AFFILIATE_DISCLOSURE = /^PetPosture may earn a commission\b/;
const TESTING_NOTE = /^Not tested by PetPosture\b/;

export function markArticleLead(html: string): string {
    LEADING_PARAGRAPH.lastIndex = 0;
    let match = LEADING_PARAGRAPH.exec(html);
    let result = '';
    let copied = 0;
    let hasDisclosure = false;

    while (match) {
        const text = match[1].replace(/<[^>]*>/g, '').trim();
        const isDisclosure = AFFILIATE_DISCLOSURE.test(text);
        const isNote = hasDisclosure && TESTING_NOTE.test(text);
        if (!isDisclosure && !isNote && !hasDisclosure) break;

        const tagStart = match.index + match[0].indexOf('<p>');
        const className = isDisclosure ? 'affiliate-disclosure' : isNote ? null : 'article-lead';
        if (className) {
            result += `${html.slice(copied, tagStart)}<p class="${className}">`;
            copied = tagStart + '<p>'.length;
        }
        hasDisclosure ||= isDisclosure;
        if (!isDisclosure && !isNote) break;
        match = LEADING_PARAGRAPH.exec(html);
    }

    return result + html.slice(copied);
}
