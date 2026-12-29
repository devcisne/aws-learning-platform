import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseContent, single } from '@/server/content/fixtures';
import type { ContentFileTexts } from '@/server/content/load-content';
import { pageFingerprint } from '@/server/content/lesson-freshness';
import type { ContentFiles } from '@/server/content/schemas';
import { createCommands, type Command, type ToolEnvironment } from './commands';

const GUIDE_URL = 'https://example.com/guide/main.md';
const DOMAIN_URL = 'https://example.com/guide/domain1.md';
const GUIDE_BYTES = new Uint8Array([1, 2, 3]);
const DOMAIN_BYTES = new Uint8Array([4, 5, 6]);
const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const SOURCE_URL = 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md';
const PAGE = '# Lambda\n<a name="cold-starts-pc"></a>\n\nBody.\n';

const json = (value: unknown): string => JSON.stringify(value, null, 2);

const LESSON = 'lambda-fundamentals/lambda-execution-model';
const LESSON_BODY = `Lambda runs code.\n\n## Sources\n\n- [Runtime](${SOURCE_URL.replace(/\.md$/, '.html')})\n`;
const REVIEWED = { [LESSON]: { 'lambda-runtime': pageFingerprint({ 'cold-starts-pc': 'hash-pc' }) } };

// Content as it lies on disk, with one question that cites a section of the one source and one reviewed lesson.
const filesOf = (change: (content: ContentFiles) => void = () => undefined): ContentFileTexts => {
    const content: ContentFiles = { ...baseContent(), questions: [single()], lessonBodies: { [LESSON]: LESSON_BODY } };
    content.blueprint.guide.pages = [
        { url: GUIDE_URL, sha256: hashOf(GUIDE_BYTES) },
        { url: DOMAIN_URL, sha256: hashOf(DOMAIN_BYTES) },
    ];
    change(content);
    return {
        'blueprint.json': json(content.blueprint),
        'structure.json': json(content.structure),
        'sources.json': json(content.sources),
        'sources.lock.json': json(content.lock),
        'lessons.lock.json': json(REVIEWED),
        'questions/lambda.json': json(content.questions),
        ...Object.fromEntries(Object.entries(content.lessonBodies).map(([id, body]) => [`lessons/${id}.md`, body])),
    };
};

// What the network answers: robots.txt allows everything, the page and the guide are there.
const reachable = (url: string): Response => {
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    if (url === SOURCE_URL) return new Response(PAGE, { status: 200 });
    if (url === GUIDE_URL) return new Response(GUIDE_BYTES, { status: 200 });
    if (url === DOMAIN_URL) return new Response(DOMAIN_BYTES, { status: 200 });
    throw new Error(`unexpected request ${url}`);
};

const environmentOf = (
    files: ContentFileTexts,
    answer: (url: string) => Response = reachable,
): ToolEnvironment & {
    writeLock: ReturnType<typeof vi.fn<ToolEnvironment['writeLock']>>;
    writeLessonsLock: ReturnType<typeof vi.fn<ToolEnvironment['writeLessonsLock']>>;
} => ({
    readFiles: () => files,
    fetchImpl: vi.fn<typeof fetch>((input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        return Promise.resolve(answer(url));
    }),
    sleep: () => Promise.resolve(),
    now: () => 0,
    userAgent: 'test',
    cache: { prepare: vi.fn(), has: () => false, read: () => '', write: vi.fn() },
    writeLock: vi.fn<ToolEnvironment['writeLock']>(),
    writeLessonsLock: vi.fn<ToolEnvironment['writeLessonsLock']>(),
});

const run = (name: string, environment: ToolEnvironment, args: string[] = []): Promise<number> => {
    const command: Command | undefined = createCommands(environment)[name];
    if (!command) throw new Error(`no command ${name}`);
    return Promise.resolve(command(args));
};

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('content:check', () => {
    it('exits with 0 when every question matches the sources it cites', async () => {
        expect(await run('check', environmentOf(filesOf()))).toBe(0);
        expect(console.log).toHaveBeenCalledWith('All 1 questions match current sources');
    });

    it('exits with 1 and names the question when a cited section has changed', async () => {
        const files = filesOf((content) => {
            const entry = content.lock['lambda-runtime'];
            if (entry) entry.sections['cold-starts-pc'] = 'a-newer-hash';
        });

        expect(await run('check', environmentOf(files))).toBe(1);
        expect(console.log).toHaveBeenCalledWith(
            'lambda-provisioned-concurrency\tlambda-runtime#cold-starts-pc\t(changed)',
        );
    });

    it('exits with 1 when a cited section has gone', async () => {
        const files = filesOf((content) => {
            const entry = content.lock['lambda-runtime'];
            if (entry) entry.sections = {};
        });

        expect(await run('check', environmentOf(files))).toBe(1);
    });

    it('exits with 1 when the content files cannot be read', async () => {
        expect(await run('check', environmentOf({ 'blueprint.json': '{' }))).toBe(1);
    });

    it('exits with 1 and names the lesson and source when a lesson page has changed', async () => {
        const files = { ...filesOf(), 'lessons.lock.json': json({ [LESSON]: { 'lambda-runtime': 'older' } }) };

        expect(await run('check', environmentOf(files))).toBe(1);
        expect(console.log).toHaveBeenCalledWith(`${LESSON}\tlambda-runtime\t(changed)`);
        expect(console.log).toHaveBeenCalledWith('1 of 1 lessons need review');
    });

    it('treats every lesson as never reviewed when there is no lessons lock', async () => {
        const files = Object.fromEntries(Object.entries(filesOf()).filter(([path]) => path !== 'lessons.lock.json'));

        expect(await run('check', environmentOf(files))).toBe(1);
        expect(console.log).toHaveBeenCalledWith(`${LESSON}\t-\t(never-reviewed)`);
    });

    it('exits with 1 when the lessons lock cannot be read', async () => {
        const files = { ...filesOf(), 'lessons.lock.json': '{' };

        expect(await run('check', environmentOf(files))).toBe(1);
    });
});

describe('content:reviewed', () => {
    const stale = { ...filesOf(), 'lessons.lock.json': json({ 'gone/lesson': { 'lambda-runtime': 'older' } }) };

    it('records the named lesson, keeping the others, so the check no longer reports it', async () => {
        const environment = environmentOf(stale);

        expect(await run('reviewed', environment, [LESSON])).toBe(0);
        const [written] = environment.writeLessonsLock.mock.calls[0] ?? [];
        expect(written).toEqual({ ...REVIEWED, 'gone/lesson': { 'lambda-runtime': 'older' } });
        expect(await run('check', environmentOf({ ...stale, 'lessons.lock.json': json(written) }))).toBe(0);
    });

    it('records every lesson with --all, dropping lessons that no longer exist', async () => {
        const environment = environmentOf(stale);

        expect(await run('reviewed', environment, ['--all'])).toBe(0);
        expect(environment.writeLessonsLock).toHaveBeenCalledWith(REVIEWED);
    });

    it('names the sources it could not record', async () => {
        const url = 'https://docs.aws.amazon.com/lambda/latest/dg/unlisted.html';
        const files = filesOf((content) => {
            content.lessonBodies[LESSON] = `${LESSON_BODY}- [Unlisted](${url})\n`;
        });

        expect(await run('reviewed', environmentOf(files), ['--all'])).toBe(0);
        expect(console.log).toHaveBeenCalledWith(`${LESSON}\t${url}\t(not-in-manifest)`);
    });

    it('fails naming an unknown lesson and records nothing', async () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const environment = environmentOf(filesOf());

        expect(await run('reviewed', environment, [LESSON, 'no/such-lesson'])).toBe(1);
        expect(errors).toHaveBeenCalledWith(expect.stringContaining('no/such-lesson'));
        expect(environment.writeLessonsLock).not.toHaveBeenCalled();
    });

    it('prints how to use it when given no lesson', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const environment = environmentOf(filesOf());

        expect(await run('reviewed', environment)).toBe(1);
        expect(environment.writeLessonsLock).not.toHaveBeenCalled();
    });
});

describe('content:fetch', () => {
    it('exits with 0 when every request worked and the exam guide is unchanged', async () => {
        const environment = environmentOf(filesOf());

        expect(await run('fetch', environment)).toBe(0);
        expect(environment.writeLock).toHaveBeenCalledTimes(1);
    });

    it('exits with 1 when a request fails outright, and still writes the lock it had', async () => {
        const environment = environmentOf(filesOf(), (url) => {
            if (url === SOURCE_URL) throw new TypeError('fetch failed');
            return reachable(url);
        });

        expect(await run('fetch', environment)).toBe(1);
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining('failed'));
        const [lock] = environment.writeLock.mock.calls[0] ?? [];
        expect(lock).toEqual(JSON.parse(filesOf()['sources.lock.json'] ?? '{}'));
    });

    it('exits with 1 when the server answers with an error', async () => {
        const environment = environmentOf(filesOf(), (url) =>
            url === SOURCE_URL ? new Response('', { status: 500 }) : reachable(url),
        );

        expect(await run('fetch', environment)).toBe(1);
    });

    it('exits with 1 and names the URL of the one guide page that has changed', async () => {
        const environment = environmentOf(filesOf(), (url) =>
            url === DOMAIN_URL ? new Response(new Uint8Array([9, 9]), { status: 200 }) : reachable(url),
        );

        expect(await run('fetch', environment)).toBe(1);
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`changed   ${DOMAIN_URL}`));
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`unchanged ${GUIDE_URL}`));
    });

    it('exits with 1 and names the URL of a guide page that cannot be fetched', async () => {
        const environment = environmentOf(filesOf(), (url) =>
            url === GUIDE_URL ? new Response('', { status: 404 }) : reachable(url),
        );

        expect(await run('fetch', environment)).toBe(1);
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`failed    ${GUIDE_URL}`));
    });

    it('exits with 0 when robots.txt keeps the tool from the guide pages', async () => {
        const environment = environmentOf(filesOf(), (url) =>
            url.endsWith('/robots.txt')
                ? new Response('User-agent: *\nDisallow: /guide/', { status: 200 })
                : reachable(url),
        );

        expect(await run('fetch', environment)).toBe(0);
        expect(console.log).toHaveBeenCalledWith(expect.stringContaining(`skipped   ${GUIDE_URL}`));
    });

    it('exits with 1, requesting nothing, when the content files cannot be read', async () => {
        const environment = environmentOf({ 'blueprint.json': '{' });

        expect(await run('fetch', environment)).toBe(1);
        expect(environment.fetchImpl).not.toHaveBeenCalled();
    });
});
