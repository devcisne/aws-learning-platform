// @vitest-environment node
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
// Whatever a page reads would be read from here. Nothing may be, before the session is checked.
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: vi.fn() }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: vi.fn() }));

const appDirectory = path.join(process.cwd(), 'src', 'app');
// The only pages a visitor without a session may open.
const PUBLIC_PAGES = ['auth/login/page.tsx', 'auth/register/page.tsx'];

const filesOnDisk = readdirSync(appDirectory, { recursive: true, encoding: 'utf8' }).map((file) =>
    file.split(path.sep).join('/'),
);

// Every page of the app, found on disk, so a page added later is covered without anyone remembering to list it.
const pageFiles = filesOnDisk.filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx')).sort();
const protectedPages = pageFiles.filter((file) => !PUBLIC_PAGES.includes(file));

type PageComponent = (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;

const loadPage = async (file: string): Promise<PageComponent> => {
    const loaded: unknown = await import(/* @vite-ignore */ path.join(appDirectory, file));
    if (
        typeof loaded !== 'object' ||
        loaded === null ||
        !('default' in loaded) ||
        typeof loaded.default !== 'function'
    ) {
        throw new Error(`${file} has no default export that is a component.`);
    }
    // A page is a function of its route and search parameters, which the check above established.
    return loaded.default as PageComponent;
};

// Every dynamic segment this app has, so one set of parameters fits any page.
const props = {
    params: Promise.resolve({ domainSlug: 'domain', topicSlug: 'topic', lessonSlug: 'lesson', attemptId: 'attempt' }),
    searchParams: Promise.resolve({}),
};

beforeEach(() => {
    cookieJar.reset();
});

describe('access to pages', () => {
    it('finds the pages, including the public ones, so the rule below is not checking nothing', () => {
        expect(pageFiles).toEqual(
            expect.arrayContaining([
                ...PUBLIC_PAGES,
                'page.tsx',
                'progress/page.tsx',
                'study/page.tsx',
                'study/domain/[domainSlug]/page.tsx',
                'study/topic/[topicSlug]/page.tsx',
                'study/topic/[topicSlug]/[lessonSlug]/page.tsx',
            ]),
        );
        expect(protectedPages.length).toBeGreaterThanOrEqual(7);
    });

    it.each(protectedPages)('%s redirects a visitor without a session to the login page', async (file) => {
        const { getCatalog } = await import('@/server/content/current-catalog');
        const { quizDeps } = await import('@/server/quiz/quiz-deps');
        const page = await loadPage(file);

        await expect(Promise.resolve().then(() => page(props))).rejects.toEqual(new Redirected('/auth/login'));

        expect(getCatalog).not.toHaveBeenCalled();
        expect(quizDeps).not.toHaveBeenCalled();
    });

    // A loading.tsx makes Next.js send a loading screen, with the status 200, before the page runs. The page's check of
    // the session then can only redirect with a script, not with a real redirect. Loading states belong inside the
    // pages, after that check (see StreamedPanel).
    it('has no loading.tsx anywhere, which would send a response before the session is checked', () => {
        expect(filesOnDisk.filter((file) => file === 'loading.tsx' || file.endsWith('/loading.tsx'))).toEqual([]);
    });
});
