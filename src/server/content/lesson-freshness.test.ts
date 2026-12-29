import { describe, expect, it } from 'vitest';
import { baseContent } from './fixtures';
import { findStaleLessons, lessonSourceUrlsOf, pageFingerprint, reviewLessons } from './lesson-freshness';

const { sources, lock } = baseContent();

const LESSON = 'lambda-fundamentals/lambda-execution-model';
const PAGE_URL = 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.html';
const UNLISTED_URL = 'https://docs.aws.amazon.com/lambda/latest/dg/unlisted.html';
const FINGERPRINT = pageFingerprint({ 'cold-starts-pc': 'hash-pc' });

const lessonWith = (...urls: string[]): string =>
    ['Lambda runs code.', '', '## Sources', '', ...urls.map((url) => `- [A page](${url})`), ''].join('\n');

const staleOf = (body: string, reviews: Record<string, Record<string, string>>, currentLock = lock) =>
    findStaleLessons({ lessonBodies: { [LESSON]: body }, sources, lock: currentLock, reviews });

describe('lessonSourceUrlsOf', () => {
    it('reads the URLs of the Sources section only, each once', () => {
        const body = [
            'See [elsewhere](https://example.com/in-the-text).',
            '## Sources',
            `- [One](${PAGE_URL})`,
            `- [One again](${PAGE_URL})`,
            `- ${UNLISTED_URL}.`,
            '## Afterwards',
            '- [Not a source](https://example.com/after)',
        ].join('\n');

        expect(lessonSourceUrlsOf(body)).toEqual([PAGE_URL, UNLISTED_URL]);
    });

    it('reads Windows line endings', () => {
        expect(lessonSourceUrlsOf(lessonWith(PAGE_URL).replaceAll('\n', '\r\n'))).toEqual([PAGE_URL]);
    });

    it('finds nothing without a Sources section', () => {
        expect(lessonSourceUrlsOf(`A [link](${PAGE_URL}).\n`)).toEqual([]);
    });
});

describe('pageFingerprint', () => {
    it('does not depend on the order the sections are recorded in', () => {
        expect(pageFingerprint({ a: '1', b: '2' })).toBe(pageFingerprint({ b: '2', a: '1' }));
    });

    it('changes when a section changes, appears or disappears', () => {
        const pages: Record<string, string>[] = [{ a: '1' }, { a: '2' }, { a: '1', b: '2' }, {}];
        const fingerprints = pages.map(pageFingerprint);

        expect(new Set(fingerprints).size).toBe(4);
    });
});

describe('findStaleLessons', () => {
    it('reports nothing for a reviewed lesson whose pages are unchanged', () => {
        const reviews = { [LESSON]: { 'lambda-runtime': FINGERPRINT } };

        expect(staleOf(lessonWith(PAGE_URL), reviews)).toEqual([]);
    });

    it.each([PAGE_URL, PAGE_URL.replace('.html', '.md'), `${PAGE_URL}#cold-starts-pc`])(
        'matches %s to the manifest page',
        (url) => {
            expect(staleOf(lessonWith(url), { [LESSON]: { 'lambda-runtime': FINGERPRINT } })).toEqual([]);
        },
    );

    it('reports a page that changed since the review', () => {
        const reviews = { [LESSON]: { 'lambda-runtime': 'older' } };

        expect(staleOf(lessonWith(PAGE_URL), reviews)).toEqual([
            { lessonId: LESSON, subject: 'lambda-runtime', reason: 'changed' },
        ]);
    });

    it('reports a source the lesson gained since the review', () => {
        expect(staleOf(lessonWith(PAGE_URL), { [LESSON]: {} })).toEqual([
            { lessonId: LESSON, subject: 'lambda-runtime', reason: 'added' },
        ]);
    });

    it('reports a source the lesson dropped since the review', () => {
        const reviews = { [LESSON]: { 'lambda-runtime': FINGERPRINT, 'lambda-old': 'x' } };

        expect(staleOf(lessonWith(PAGE_URL), reviews)).toEqual([
            { lessonId: LESSON, subject: 'lambda-old', reason: 'no-longer-listed' },
        ]);
    });

    it('reports a lesson that was never reviewed, once', () => {
        expect(staleOf(lessonWith(PAGE_URL), {})).toEqual([{ lessonId: LESSON, reason: 'never-reviewed' }]);
    });

    it('reports a URL that is not in the manifest, even once the lesson is reviewed', () => {
        const reviews = { [LESSON]: { 'lambda-runtime': FINGERPRINT } };

        expect(staleOf(lessonWith(PAGE_URL, UNLISTED_URL), reviews)).toEqual([
            { lessonId: LESSON, subject: UNLISTED_URL, reason: 'not-in-manifest' },
        ]);
    });

    it('reports a manifest page that has no lock entry', () => {
        const reviews = { [LESSON]: { 'lambda-runtime': FINGERPRINT } };

        expect(staleOf(lessonWith(PAGE_URL), reviews, {})).toEqual([
            { lessonId: LESSON, subject: 'lambda-runtime', reason: 'not-fetched' },
        ]);
    });

    it('reports a lesson with no listed sources', () => {
        expect(staleOf('No sources here.\n', { [LESSON]: {} })).toEqual([{ lessonId: LESSON, reason: 'no-sources' }]);
    });
});

describe('reviewLessons', () => {
    it('records the current fingerprint of every page that can be matched', () => {
        const lessonBodies = { [LESSON]: lessonWith(PAGE_URL, UNLISTED_URL) };

        expect(reviewLessons([LESSON], { lessonBodies, sources, lock })).toEqual({
            [LESSON]: { 'lambda-runtime': FINGERPRINT },
        });
    });

    it('records only the lessons named', () => {
        const lessonBodies = { [LESSON]: lessonWith(PAGE_URL), 'other/lesson': lessonWith(PAGE_URL) };

        expect(Object.keys(reviewLessons(['other/lesson'], { lessonBodies, sources, lock }))).toEqual(['other/lesson']);
    });
});
