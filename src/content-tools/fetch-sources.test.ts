import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { SourceEntry, SourcesLock } from '@/server/content/schemas';
import { fetchSources, type FetchSourcesOptions } from './fetch-sources';
import { sectionHashes } from './sections';

const PAGE = '# Lambda\n<a name="intro"></a>\n\nBody one.\n\n## Limits\n<a name="limits"></a>\n\nFifteen minutes.\n';
const LAMBDA: SourceEntry = {
    id: 'lambda-runtime',
    url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md',
    title: 'Runtime',
};
const SQS: SourceEntry = {
    id: 'sqs-visibility',
    url: 'https://docs.aws.amazon.com/sqs/latest/dg/visibility.md',
    title: 'Visibility',
};
const ROBOTS = 'User-agent: *\nDisallow: /AmazonCloudFront/2008-06-30/\nDisallow: /blocked/\n';

type Route = (init?: Parameters<typeof fetch>[1]) => Response;

const setup = (routes: Record<string, Route>, overrides: Partial<FetchSourcesOptions> = {}) => {
    let clock = 0;
    const requests: Array<{ url: string; at: number; headers: Headers }> = [];
    const fetchImpl = vi.fn<typeof fetch>((input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        requests.push({ url, at: clock, headers: new Headers(init?.headers) });
        const route = routes[url];
        if (!route) return Promise.reject(new Error(`unexpected request ${url}`));
        return Promise.resolve(route(init));
    });
    const cache = new Map<string, string>();
    const options: FetchSourcesOptions = {
        sources: [LAMBDA],
        lock: {},
        fetchImpl,
        sleep: (ms) => {
            clock += ms;
            return Promise.resolve();
        },
        now: () => clock,
        hasCache: (id) => cache.has(id),
        writeCache: (id, text) => {
            cache.set(id, text);
        },
        userAgent: 'aws-learning-platform-content-check/test',
        ...overrides,
    };
    return { options, requests, cache };
};

const robots: Route = () => new Response(ROBOTS, { status: 200 });
const page =
    (body = PAGE, etag = '"v1"'): Route =>
    () =>
        new Response(body, { status: 200, headers: { etag, 'last-modified': 'Wed, 11 Nov 2026 10:46:35 GMT' } });

describe('fetchSources', () => {
    it('records section hashes, ETag, and Last-Modified, and caches the text', async () => {
        const { options, cache, requests } = setup({
            'https://docs.aws.amazon.com/robots.txt': robots,
            [LAMBDA.url]: page(),
        });

        const result = await fetchSources(options);

        expect(result.ok).toBe(true);
        expect(result.results).toEqual([{ sourceId: LAMBDA.id, status: 'updated', httpStatus: 200 }]);
        expect(result.lock[LAMBDA.id]).toMatchObject({
            url: LAMBDA.url,
            etag: '"v1"',
            lastModified: 'Wed, 11 Nov 2026 10:46:35 GMT',
            sections: sectionHashes(PAGE),
        });
        expect(cache.get(LAMBDA.id)).toBe(PAGE);
        expect(
            requests.every(
                (request) => request.headers.get('user-agent') === 'aws-learning-platform-content-check/test',
            ),
        ).toBe(true);
    });

    it('waits at least one second between requests', async () => {
        const { options, requests } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: page(),
                [SQS.url]: page(),
            },
            { sources: [LAMBDA, SQS] },
        );

        await fetchSources(options);

        const gaps = requests.slice(1).map((request, index) => request.at - (requests[index]?.at ?? 0));
        expect(requests).toHaveLength(3);
        expect(gaps.every((gap) => gap >= 1000)).toBe(true);
    });

    it('sends If-None-Match when cached and keeps the entry on 304', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: '"v1"',
                lastModified: null,
                sections: { intro: 'aaa' },
            },
        };
        const { options, requests, cache } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: () => new Response(null, { status: 304 }),
            },
            { lock: previous },
        );
        cache.set(LAMBDA.id, PAGE);

        const result = await fetchSources(options);

        expect(requests[1]?.headers.get('if-none-match')).toBe('"v1"');
        expect(result.results[0]).toEqual({ sourceId: LAMBDA.id, status: 'unchanged', httpStatus: 304 });
        expect(result.lock[LAMBDA.id]).toEqual(previous[LAMBDA.id]);
    });

    it('keeps fetchedAt when a 200 response has the same sections, so the lock only changes with content', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: '"v1"',
                lastModified: null,
                sections: sectionHashes(PAGE),
            },
        };
        const { options } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: page(PAGE, '"v2"'),
            },
            { lock: previous },
        );

        const result = await fetchSources(options);

        expect(result.results[0]?.status).toBe('unchanged');
        expect(result.lock[LAMBDA.id]?.fetchedAt).toBe('2026-01-01T00:00:00.000Z');
        expect(result.lock[LAMBDA.id]?.etag).toBe('"v2"');
    });

    it('does not send If-None-Match when the page is not cached locally', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: '"v1"',
                lastModified: null,
                sections: {},
            },
        };
        const { options, requests } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: page(),
            },
            { lock: previous },
        );

        await fetchSources(options);

        expect(requests[1]?.headers.has('if-none-match')).toBe(false);
    });

    it('skips URLs disallowed by robots.txt without requesting them', async () => {
        const blocked: SourceEntry = {
            id: 'blocked',
            url: 'https://docs.aws.amazon.com/blocked/page.md',
            title: 'Blocked',
        };
        const { options, requests } = setup(
            { 'https://docs.aws.amazon.com/robots.txt': robots },
            { sources: [blocked] },
        );

        const result = await fetchSources(options);

        expect(result.results).toEqual([
            { sourceId: 'blocked', status: 'skipped', detail: 'disallowed by robots.txt' },
        ]);
        expect(requests.map((request) => request.url)).toEqual(['https://docs.aws.amazon.com/robots.txt']);
        expect(result.ok).toBe(true);
    });

    it('does not fetch from a host whose robots.txt returns a server error', async () => {
        const { options, requests } = setup({
            'https://docs.aws.amazon.com/robots.txt': () => new Response('', { status: 503 }),
        });

        const result = await fetchSources(options);

        expect(result.results).toEqual([{ sourceId: LAMBDA.id, status: 'failed', detail: 'robots.txt unavailable' }]);
        expect(requests).toHaveLength(1);
        expect(result.ok).toBe(false);
    });

    it('keeps the previous entry on failure, continues, and reports not ok', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: null,
                lastModified: null,
                sections: { intro: 'aaa' },
            },
        };
        const { options } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: () => new Response('nope', { status: 503 }),
                [SQS.url]: page(),
            },
            { sources: [LAMBDA, SQS], lock: previous },
        );

        const result = await fetchSources(options);

        expect(result.ok).toBe(false);
        expect(result.results).toEqual([
            { sourceId: LAMBDA.id, status: 'failed', httpStatus: 503 },
            { sourceId: SQS.id, status: 'updated', httpStatus: 200 },
        ]);
        expect(result.lock[LAMBDA.id]).toEqual(previous[LAMBDA.id]);
    });

    it('keeps the cached text, and writes nothing, when the server answers 304', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: '"v1"',
                lastModified: null,
                sections: { intro: 'aaa' },
            },
        };
        const writeCache = vi.fn<(sourceId: string, text: string) => void>();
        const { options, cache } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: () => new Response(null, { status: 304 }),
            },
            { lock: previous, writeCache },
        );
        cache.set(LAMBDA.id, PAGE);

        await fetchSources(options);

        expect(writeCache).not.toHaveBeenCalled();
        expect(cache.get(LAMBDA.id)).toBe(PAGE);
    });

    it('reports a request that fails outright, keeps the previous entry and is not ok', async () => {
        const previous: SourcesLock = {
            [LAMBDA.id]: {
                url: LAMBDA.url,
                fetchedAt: '2026-01-01T00:00:00.000Z',
                etag: null,
                lastModified: null,
                sections: { intro: 'aaa' },
            },
        };
        const { options, cache } = setup(
            {
                'https://docs.aws.amazon.com/robots.txt': robots,
                [LAMBDA.url]: () => {
                    throw new TypeError('fetch failed');
                },
            },
            { lock: previous },
        );

        const result = await fetchSources(options);

        expect(result.ok).toBe(false);
        expect(result.results).toEqual([{ sourceId: LAMBDA.id, status: 'failed', detail: 'TypeError: fetch failed' }]);
        expect(result.lock[LAMBDA.id]).toEqual(previous[LAMBDA.id]);
        expect(cache.size).toBe(0);
    });

    describe('the exam guide pages', () => {
        const HOST = 'https://guide.example.com';
        const MAIN = `${HOST}/guide/main.md`;
        const DOMAIN = `${HOST}/guide/domain1.md`;
        const bytes = (...values: number[]): Uint8Array<ArrayBuffer> => new Uint8Array(values);
        const hashOf = (value: Uint8Array<ArrayBuffer>): string => createHash('sha256').update(value).digest('hex');
        const guidePages = [
            { url: MAIN, sha256: hashOf(bytes(1)) },
            { url: DOMAIN, sha256: hashOf(bytes(2)) },
        ];
        const allowAll: Route = () => new Response('', { status: 404 });
        const served =
            (value: Uint8Array<ArrayBuffer>): Route =>
            () =>
                new Response(value, { status: 200 });

        it('reports every page as unchanged, requesting robots.txt once and then each page in order', async () => {
            const { options, requests } = setup(
                { [`${HOST}/robots.txt`]: allowAll, [MAIN]: served(bytes(1)), [DOMAIN]: served(bytes(2)) },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages).toEqual([
                { url: MAIN, status: 'unchanged' },
                { url: DOMAIN, status: 'unchanged' },
            ]);
            expect(requests.map((request) => request.url)).toEqual([`${HOST}/robots.txt`, MAIN, DOMAIN]);
            expect(result.ok).toBe(true);
        });

        it('names only the page whose bytes changed, and is not ok', async () => {
            const { options } = setup(
                { [`${HOST}/robots.txt`]: allowAll, [MAIN]: served(bytes(1)), [DOMAIN]: served(bytes(9)) },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages).toEqual([
                { url: MAIN, status: 'unchanged' },
                { url: DOMAIN, status: 'changed' },
            ]);
            expect(result.ok).toBe(false);
        });

        it('keeps checking the other pages after one has changed', async () => {
            const { options, requests } = setup(
                { [`${HOST}/robots.txt`]: allowAll, [MAIN]: served(bytes(9)), [DOMAIN]: served(bytes(2)) },
                { sources: [], guidePages },
            );

            await fetchSources(options);

            expect(requests.map((request) => request.url)).toContain(DOMAIN);
        });

        it('does not request pages that robots.txt disallows, and is still ok', async () => {
            const { options, requests } = setup(
                { [`${HOST}/robots.txt`]: () => new Response('User-agent: *\nDisallow: /guide', { status: 200 }) },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages).toEqual([
                { url: MAIN, status: 'skipped', detail: 'disallowed by robots.txt' },
                { url: DOMAIN, status: 'skipped', detail: 'disallowed by robots.txt' },
            ]);
            expect(requests.map((request) => request.url)).toEqual([`${HOST}/robots.txt`]);
            expect(result.ok).toBe(true);
        });

        it('does not request pages when robots.txt cannot be read, and is not ok', async () => {
            const { options, requests } = setup(
                { [`${HOST}/robots.txt`]: () => new Response('', { status: 503 }) },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages.map(({ status }) => status)).toEqual(['failed', 'failed']);
            expect(requests.map((request) => request.url)).toEqual([`${HOST}/robots.txt`]);
            expect(result.ok).toBe(false);
        });

        it('reports a page the server refuses as failed, still checks the next, and is not ok', async () => {
            const { options } = setup(
                {
                    [`${HOST}/robots.txt`]: allowAll,
                    [MAIN]: () => new Response('', { status: 404 }),
                    [DOMAIN]: served(bytes(2)),
                },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages).toEqual([
                { url: MAIN, status: 'failed', detail: 'HTTP 404' },
                { url: DOMAIN, status: 'unchanged' },
            ]);
            expect(result.ok).toBe(false);
        });

        it('reports a page whose request throws as failed, and is not ok', async () => {
            const { options } = setup(
                {
                    [`${HOST}/robots.txt`]: allowAll,
                    [MAIN]: () => {
                        throw new TypeError('fetch failed');
                    },
                    [DOMAIN]: served(bytes(2)),
                },
                { sources: [], guidePages },
            );

            const result = await fetchSources(options);

            expect(result.guidePages[0]).toEqual({ url: MAIN, status: 'failed', detail: 'TypeError: fetch failed' });
            expect(result.ok).toBe(false);
        });
    });

    it('has no guide results when there are no pages to watch', async () => {
        const { options } = setup({ 'https://docs.aws.amazon.com/robots.txt': robots }, { sources: [] });

        expect((await fetchSources(options)).guidePages).toEqual([]);
    });
});
