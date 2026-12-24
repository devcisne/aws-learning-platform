import { createHash } from 'node:crypto';

export type DocSection = {
    anchor: string;
    text: string;
};

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const ANCHOR = /^\s*<a name="([^"]+)"><\/a>\s*$/;
const FENCE = /^\s*(```|~~~)/;
export const INTRO_ANCHOR = '_intro';

const slugify = (heading: string): string =>
    heading
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

// Cosmetic differences (trailing spaces, extra blank lines) must not change a section's hash.
const normalize = (text: string): string =>
    text
        .split('\n')
        .map((line) => line.replace(/\s+$/, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

export const hashSection = (text: string): string => createHash('sha256').update(normalize(text)).digest('hex');

// AWS Markdown pages put `<a name="id"></a>` on the line after each heading. A section runs from
// its heading to the next heading; headings without an anchor use their slug.
export const sectionize = (markdown: string): DocSection[] => {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    type OpenSection = { anchor: string; lines: string[] };
    const intro: OpenSection = { anchor: INTRO_ANCHOR, lines: [] };
    const sections: OpenSection[] = [intro];
    let current = intro;
    let inFence = false;

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? '';

        if (FENCE.test(line)) inFence = !inFence;
        const heading = inFence ? null : HEADING.exec(line);

        if (heading) {
            const anchor = ANCHOR.exec(lines[index + 1] ?? '');
            current = { anchor: anchor?.[1] ?? slugify(heading[1] ?? ''), lines: [line] };
            sections.push(current);
            if (anchor) index += 1;
            continue;
        }

        if (ANCHOR.test(line)) continue;
        current.lines.push(line);
    }

    const nonEmpty = sections
        .map((section) => ({ anchor: section.anchor, text: normalize(section.lines.join('\n')) }))
        .filter((section) => section.text.length > 0);

    return uniqueAnchors(nonEmpty);
};

// Repeated anchors would overwrite each other in sectionHashes. The first occurrence keeps its name;
// later ones get `-2`, `-3`, ... in document order, skipping any name another section already uses
// (even one that appears later on the page), so explicit anchors are never renamed by a collision.
const uniqueAnchors = (sections: DocSection[]): DocSection[] => {
    const taken = new Set(sections.map((section) => section.anchor));
    const seen = new Set<string>();

    return sections.map((section) => {
        if (!seen.has(section.anchor)) {
            seen.add(section.anchor);
            return section;
        }

        let suffix = 2;
        while (taken.has(`${section.anchor}-${suffix}`)) suffix += 1;
        const anchor = `${section.anchor}-${suffix}`;
        taken.add(anchor);
        seen.add(anchor);
        return { anchor, text: section.text };
    });
};

export const sectionHashes = (markdown: string): Record<string, string> =>
    Object.fromEntries(sectionize(markdown).map((section) => [section.anchor, hashSection(section.text)]));
