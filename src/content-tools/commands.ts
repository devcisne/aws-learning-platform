import { findStaleQuestions } from '@/server/content/freshness';
import { findStaleLessons, reviewLessons, type StaleLesson } from '@/server/content/lesson-freshness';
import { checkContent, parseContent, parseLessonsLock, type ContentFileTexts } from '@/server/content/load-content';
import type { ContentFiles, LessonsLock, SourcesLock } from '@/server/content/schemas';
import type { ValidationError } from '@/server/content/validate';
import { fetchSources } from './fetch-sources';
import { hashSection, sectionize } from './sections';

// Everything the commands touch outside themselves, so a test can run them on content of its own, with no network
// and no files. `cli.ts` supplies the real ones.
export type ToolEnvironment = {
    readFiles: () => ContentFileTexts;
    fetchImpl: typeof fetch;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
    userAgent: string;
    // Downloaded AWS pages; kept out of Git, only their section hashes are committed.
    cache: {
        prepare: () => void;
        has: (sourceId: string) => boolean;
        read: (sourceId: string) => string;
        write: (sourceId: string, text: string) => void;
    };
    writeLock: (lock: SourcesLock) => void;
    writeLessonsLock: (lock: LessonsLock) => void;
};

// The exit code of the process.
export type Command = (args: string[]) => number | Promise<number>;

const printErrors = (errors: ValidationError[]): void => {
    for (const error of errors) console.log(`${error.subject}\t${error.rule}\t${error.detail}`);
};

const printStaleLesson = (stale: StaleLesson): void => {
    console.log(`${stale.lessonId}\t${'subject' in stale ? stale.subject : '-'}\t(${stale.reason})`);
};

export const createCommands = (environment: ToolEnvironment): Record<string, Command> => {
    // Fetch and check only need well-formed files, not valid questions, so they can repair a broken bank.
    const parseOrReport = (): ContentFiles | null => {
        const parsed = parseContent(environment.readFiles());
        if (parsed.ok) return parsed.value;
        printErrors(parsed.errors);
        console.log(`${parsed.errors.length} problem(s) in the content files`);
        return null;
    };

    const parseReviewsOrReport = (): LessonsLock | null => {
        const parsed = parseLessonsLock(environment.readFiles());
        if (parsed.ok) return parsed.value;
        printErrors(parsed.errors);
        return null;
    };

    return {
        // Refresh the local cache and the committed lock file from AWS.
        fetch: async () => {
            const content = parseOrReport();
            if (!content) return 1;
            environment.cache.prepare();

            const result = await fetchSources({
                sources: content.sources,
                lock: content.lock,
                guidePages: content.blueprint.guide.pages,
                fetchImpl: environment.fetchImpl,
                sleep: environment.sleep,
                now: environment.now,
                hasCache: environment.cache.has,
                writeCache: environment.cache.write,
                userAgent: environment.userAgent,
            });

            environment.writeLock(result.lock);
            for (const entry of result.results) {
                console.log(
                    `${entry.status.padEnd(9)} ${entry.sourceId}${entry.httpStatus ? `  HTTP ${entry.httpStatus}` : ''}${entry.detail ? `  ${entry.detail}` : ''}`,
                );
            }
            for (const page of result.guidePages) {
                const note = page.status === 'changed' ? '  exam guide page changed: review blueprint.json' : '';
                console.log(`${page.status.padEnd(9)} ${page.url}${page.detail ? `  ${page.detail}` : ''}${note}`);
            }
            return result.ok ? 0 : 1;
        },

        // Print a cached source's anchors and section hashes, for writing question citations.
        hashes: ([sourceId]) => {
            if (!sourceId || !environment.cache.has(sourceId)) {
                console.error(
                    `Usage: content:hashes <sourceId>  (run content:fetch first; no cache for "${sourceId ?? ''}")`,
                );
                return 1;
            }
            for (const section of sectionize(environment.cache.read(sourceId))) {
                const heading = (section.text.split('\n')[0] ?? '').replace(/^#+\s*/, '');
                console.log(`${section.anchor}\t${hashSection(section.text)}\t${heading.slice(0, 70)}`);
            }
            return 0;
        },

        validate: () => {
            const check = checkContent(environment.readFiles());
            if (check.valid) {
                console.log(`${check.content.questions.length} questions valid`);
                return 0;
            }
            printErrors(check.errors);
            const scope = check.content ? `${check.content.questions.length} questions` : 'the content files';
            console.log(`${check.errors.length} problem(s) in ${scope}`);
            return 1;
        },

        // Lists questions whose cited documentation sections changed since they were written, and lessons whose
        // source pages changed since they were reviewed.
        check: () => {
            const content = parseOrReport();
            const reviews = parseReviewsOrReport();
            if (!content || !reviews) return 1;

            const stale = findStaleQuestions(content.questions, content.lock);
            for (const citation of stale) {
                console.log(`${citation.key}\t${citation.sourceId}#${citation.anchor}\t(${citation.reason})`);
            }
            const staleKeys = new Set(stale.map((citation) => citation.key)).size;
            console.log(
                staleKeys
                    ? `${staleKeys} of ${content.questions.length} questions need review`
                    : `All ${content.questions.length} questions match current sources`,
            );

            const staleLessons = findStaleLessons({ ...content, reviews });
            staleLessons.forEach(printStaleLesson);
            const lessonCount = Object.keys(content.lessonBodies).length;
            const staleLessonCount = new Set(staleLessons.map((lesson) => lesson.lessonId)).size;
            console.log(
                staleLessonCount
                    ? `${staleLessonCount} of ${lessonCount} lessons need review`
                    : `All ${lessonCount} lessons match their reviewed sources`,
            );
            return stale.length || staleLessons.length ? 1 : 0;
        },

        // Record that lessons were read against the cached pages as they are now.
        reviewed: (args) => {
            if (args.length === 0) {
                console.error('Usage: content:reviewed <topic/lesson>... | --all');
                return 1;
            }
            const content = parseOrReport();
            const reviews = parseReviewsOrReport();
            if (!content || !reviews) return 1;

            const all = args.includes('--all');
            const unknown = args.filter((arg) => arg !== '--all' && !Object.hasOwn(content.lessonBodies, arg));
            if (unknown.length > 0) {
                console.error(`No such lesson: ${unknown.join(', ')}. Nothing recorded.`);
                return 1;
            }

            const lessonIds = all ? Object.keys(content.lessonBodies) : args;
            const recorded = reviewLessons(lessonIds, content);
            // With --all the file is rebuilt, which drops lessons that no longer exist.
            const updated = all ? recorded : { ...reviews, ...recorded };
            environment.writeLessonsLock(updated);

            // Whatever the check would still say about these lessons could not be recorded.
            findStaleLessons({ ...content, reviews: updated })
                .filter((lesson) => lessonIds.includes(lesson.lessonId))
                .forEach(printStaleLesson);
            console.log(`Recorded ${lessonIds.length} lesson(s) as reviewed`);
            return 0;
        },
    };
};
