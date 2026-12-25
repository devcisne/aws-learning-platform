// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startAttempt } from '@/server/quiz/start';
import {
    catalogOf,
    createTestDatabase,
    createTestQuizDeps,
    START,
    storedState,
    USER_ID,
} from '@/server/quiz/test-support';
import { cookieJar } from '@/test/next-mocks';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

// The real session and quiz code run against this database. Nothing is signed in.
const db = createTestDatabase();
const catalog = catalogOf([2, 0, 0, 0]);
vi.mock('@/server/db/app-database', () => ({ getAppDatabase: () => db }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: () => catalog }));

const sourceDirectory = path.join(process.cwd(), 'src');

// The only actions a visitor without a session may call: logging in and registering are what such a visitor does,
// and logging out must work whatever state the session is in. Anything else must be listed here by someone who has
// decided it is public, and the other tests of this file show that nothing else is.
const PUBLIC_ACTIONS = [
    'src/app/auth/actions.ts#logIn',
    'src/app/auth/actions.ts#register',
    'src/app/auth/actions.ts#logOut',
];

// A file declares Server Actions with the directive as its first statement, after any comments.
const FILE_DIRECTIVE = /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*['"]use server['"]/;
// The directive anywhere else would make single functions Server Actions, which this test could not call.
const ANY_DIRECTIVE = /^\s*['"]use server['"];?\s*$/m;

const sourceFiles = readdirSync(sourceDirectory, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec)\.tsx?$/.test(file))
    .sort();

// Every file with the directive, found on disk, so an action added later is covered without anyone listing it.
const actionFiles = sourceFiles.filter((file) =>
    ANY_DIRECTIVE.test(readFileSync(path.join(sourceDirectory, file), 'utf8')),
);

type Action = (input: unknown) => Promise<unknown>;
const isAction = (value: unknown): value is Action => typeof value === 'function';

// Calling a Server Action is calling its function. Every export of such a file is one.
const exportedActions = async (file: string): Promise<{ id: string; exported: unknown }[]> => {
    const loaded = (await import(/* @vite-ignore */ path.join(sourceDirectory, file))) as Record<string, unknown>;
    return Object.entries(loaded).map(([name, exported]) => ({ id: `src/${file}#${name}`, exported }));
};

const actions = (await Promise.all(actionFiles.map(exportedActions))).flat();
const protectedActions = actions.filter(({ id }) => !PUBLIC_ACTIONS.includes(id));

// One input that is valid for every protected action, so an action whose check is missing would do real work with it.
const input = {
    mode: 'mixed',
    limit: 1,
    attemptId: 'attempt-1',
    questionKey: 'development-0',
    selectedOptionIds: ['a'],
};

const everythingStored = (): string => storedState(db);

// Something to change, so an unguarded action has an effect to show.
await startAttempt(createTestQuizDeps({ db, catalog, now: () => START }), USER_ID, { mode: 'mixed' });

beforeEach(() => {
    cookieJar.reset();
});

describe('Server Actions without a session', () => {
    it('are found on disk, so the rules below are not checking nothing', () => {
        expect(actionFiles).toEqual(expect.arrayContaining(['app/auth/actions.ts', 'app/quiz/actions.ts']));
        expect(actions.map(({ id }) => id)).toEqual(
            expect.arrayContaining(['src/app/quiz/actions.ts#startQuiz', 'src/app/quiz/actions.ts#submitAnswer']),
        );
        expect(protectedActions.length).toBeGreaterThanOrEqual(3);
    });

    it('only list public actions that exist', () => {
        const found = actions.map(({ id }) => id);

        expect(PUBLIC_ACTIONS.filter((id) => !found.includes(id))).toEqual([]);
    });

    it('have the directive at the top of their file, never on single functions', () => {
        const misplaced = actionFiles.filter(
            (file) => !FILE_DIRECTIVE.test(readFileSync(path.join(sourceDirectory, file), 'utf8')),
        );

        expect(misplaced).toEqual([]);
    });

    it.each(protectedActions.map(({ id, exported }) => [id, exported] as const))(
        '%s answers signed_out and changes nothing',
        async (_id, exported) => {
            if (!isAction(exported))
                throw new Error('A file with the directive exports something that is not a function.');
            const before = everythingStored();

            await expect(exported(input)).resolves.toMatchObject({ ok: false, code: 'signed_out' });

            expect(everythingStored()).toBe(before);
        },
    );

    it.each(protectedActions.map(({ id, exported }) => [id, exported] as const))(
        '%s answers signed_out for a session cookie that matches nothing',
        async (_id, exported) => {
            if (!isAction(exported))
                throw new Error('A file with the directive exports something that is not a function.');
            cookieJar.values.set('session', 'a-token-that-was-never-issued');
            const before = everythingStored();

            await expect(exported(input)).resolves.toMatchObject({ ok: false, code: 'signed_out' });

            expect(everythingStored()).toBe(before);
        },
    );
});
