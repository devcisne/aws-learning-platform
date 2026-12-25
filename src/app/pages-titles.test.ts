// @vitest-environment node
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: vi.fn() }));
vi.mock('@/server/quiz/quiz-deps', () => ({ quizDeps: vi.fn() }));

const appDirectory = path.join(process.cwd(), 'src', 'app');

// Every page and not-found page of the app, found on disk, so one added later is covered without anyone listing it.
const screens = readdirSync(appDirectory, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /(^|\/)(page|not-found)\.tsx$/.test(file))
    .sort();

describe('titles of pages', () => {
    it('finds the pages, so the rule below is not checking nothing', () => {
        expect(screens).toEqual(expect.arrayContaining(['page.tsx', 'progress/page.tsx', 'study/page.tsx']));
    });

    // Without its own title a page would show the name of the app, and a person with many tabs open could not tell
    // them apart, nor a screen reader user know which page they are on.
    it.each(screens)('%s sets its own title', async (file) => {
        const loaded: unknown = await import(/* @vite-ignore */ path.join(appDirectory, file));

        expect(loaded).toSatisfy(
            (module: object) => 'generateMetadata' in module || ('metadata' in module && hasTitle(module.metadata)),
        );
    });
});

const hasTitle = (metadata: unknown): boolean =>
    typeof metadata === 'object' && metadata !== null && 'title' in metadata && Boolean(metadata.title);
