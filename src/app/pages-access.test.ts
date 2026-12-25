// @vitest-environment node
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieJar, Redirected } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
// Whatever a page loads would be loaded from here. Nothing may be, before the session is checked.
vi.mock('@/lib/content-api', () => ({ fetchExamDomains: vi.fn(), fetchTopicLessons: vi.fn() }));

const appDirectory = path.join(process.cwd(), 'src', 'app');
// The only pages a visitor without a session may open.
const PUBLIC_PAGES = ['auth/login/page.tsx', 'auth/register/page.tsx'];

// Every page of the app, found on disk, so a page added later is covered without anyone remembering to list it.
const pageFiles = readdirSync(appDirectory, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx'))
    .sort();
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
    params: Promise.resolve({ domainId: 'domain', topicId: 'topic', attemptId: 'attempt' }),
    searchParams: Promise.resolve({}),
};

beforeEach(() => {
    cookieJar.reset();
});

describe('access to pages', () => {
    it('finds the pages, including the public ones, so the rule below is not checking nothing', () => {
        expect(pageFiles).toEqual(expect.arrayContaining([...PUBLIC_PAGES, 'page.tsx', 'study/page.tsx']));
        expect(protectedPages.length).toBeGreaterThanOrEqual(6);
    });

    it.each(protectedPages)('%s redirects a visitor without a session to the login page', async (file) => {
        const { fetchExamDomains, fetchTopicLessons } = await import('@/lib/content-api');
        const page = await loadPage(file);

        await expect(Promise.resolve().then(() => page(props))).rejects.toEqual(new Redirected('/auth/login'));

        expect(fetchExamDomains).not.toHaveBeenCalled();
        expect(fetchTopicLessons).not.toHaveBeenCalled();
    });
});
