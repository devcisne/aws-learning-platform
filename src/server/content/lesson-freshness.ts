import { createHash } from 'node:crypto';
import type { LessonsLock, SourceEntry, SourcesLock } from './schemas';

export type StaleLesson =
    | { lessonId: string; reason: 'never-reviewed' | 'no-sources' }
    // `subject` is the source id, or the URL when the manifest has no source for it.
    | {
          lessonId: string;
          subject: string;
          reason: 'changed' | 'added' | 'no-longer-listed' | 'not-in-manifest' | 'not-fetched';
      };

export type LessonSources = {
    lessonBodies: Record<string, string>;
    sources: readonly SourceEntry[];
    lock: SourcesLock;
};

const SOURCES_HEADING = /^## Sources[ \t]*$/;
const NEXT_SECTION = /^#{1,2}[ \t]/;
const URL_IN_TEXT = /https?:\/\/[^\s<>()[\]]+/g;

// The URLs of a lesson's "## Sources" list, the only record of what it was written from.
export const lessonSourceUrlsOf = (body: string): string[] => {
    const lines = body.split(/\r?\n/);
    const heading = lines.findIndex((line) => SOURCES_HEADING.test(line));
    if (heading < 0) return [];

    const rest = lines.slice(heading + 1);
    const end = rest.findIndex((line) => NEXT_SECTION.test(line));
    const urls = rest.slice(0, end < 0 ? rest.length : end).flatMap((line) => line.match(URL_IN_TEXT) ?? []);
    return [...new Set(urls.map((url) => url.replace(/[.,;:]+$/, '')))];
};

// One hash for a whole page; sorted so that only the sections themselves count, not the order they are stored in.
export const pageFingerprint = (sections: Readonly<Record<string, string>>): string =>
    createHash('sha256')
        .update(JSON.stringify(Object.entries(sections).sort(([left], [right]) => (left < right ? -1 : 1))))
        .digest('hex');

type ListedPages = {
    // Current fingerprint of every listed page that can be matched, by source id.
    fingerprints: Record<string, string>;
    unmatched: { subject: string; reason: 'not-in-manifest' | 'not-fetched' }[];
    listsNothing: boolean;
};

// Lessons link the page people read (.html); the manifest holds the same page as Markdown (.md).
const manifestUrlOf = (url: string): string => url.replace(/#.*$/, '').replace(/\.html$/, '.md');

const listedPagesOf = (body: string, idByUrl: ReadonlyMap<string, string>, lock: SourcesLock): ListedPages => {
    const urls = lessonSourceUrlsOf(body);
    const pages: ListedPages = { fingerprints: {}, unmatched: [], listsNothing: urls.length === 0 };

    for (const url of urls) {
        const sourceId = idByUrl.get(manifestUrlOf(url));
        if (sourceId === undefined) {
            pages.unmatched.push({ subject: url, reason: 'not-in-manifest' });
            continue;
        }
        const entry = lock[sourceId];
        if (entry) pages.fingerprints[sourceId] = pageFingerprint(entry.sections);
        else pages.unmatched.push({ subject: sourceId, reason: 'not-fetched' });
    }

    return pages;
};

const idByUrlOf = (sources: readonly SourceEntry[]): Map<string, string> =>
    new Map(sources.map((source) => [source.url, source.id]));

// A lesson needs review when what it lists no longer matches what was recorded at its last review.
export const findStaleLessons = ({
    lessonBodies,
    sources,
    lock,
    reviews,
}: LessonSources & { reviews: LessonsLock }): StaleLesson[] => {
    const idByUrl = idByUrlOf(sources);

    return Object.entries(lessonBodies)
        .sort(([left], [right]) => (left < right ? -1 : 1))
        .flatMap(([lessonId, body]): StaleLesson[] => {
            const { fingerprints, unmatched, listsNothing } = listedPagesOf(body, idByUrl, lock);
            const problems = unmatched.map((page): StaleLesson => ({ lessonId, ...page }));
            if (listsNothing) return [{ lessonId, reason: 'no-sources' }];

            const reviewed = reviews[lessonId];
            if (!reviewed) return [{ lessonId, reason: 'never-reviewed' }, ...problems];

            const differences = Object.entries(fingerprints).flatMap(([subject, current]): StaleLesson[] => {
                if (reviewed[subject] === current) return [];
                return [{ lessonId, subject, reason: subject in reviewed ? 'changed' : 'added' }];
            });
            // A page that is listed but not fetched is already reported, so it is not "no longer listed" too.
            const listed = new Set([...Object.keys(fingerprints), ...unmatched.map((page) => page.subject)]);
            const dropped = Object.keys(reviewed)
                .filter((subject) => !listed.has(subject))
                .map((subject): StaleLesson => ({ lessonId, subject, reason: 'no-longer-listed' }));

            return [...differences, ...dropped, ...problems];
        });
};

// What to record for the lessons named: the pages that can be matched, as they are now.
export const reviewLessons = (
    lessonIds: readonly string[],
    { lessonBodies, sources, lock }: LessonSources,
): LessonsLock => {
    const idByUrl = idByUrlOf(sources);

    return Object.fromEntries(
        lessonIds.map((lessonId) => [
            lessonId,
            listedPagesOf(lessonBodies[lessonId] ?? '', idByUrl, lock).fingerprints,
        ]),
    );
};
