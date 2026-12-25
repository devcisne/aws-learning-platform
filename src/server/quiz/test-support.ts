import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { buildCatalog, type Catalog } from '../content/catalog';
import { baseContent, single } from '../content/fixtures';
import type { Question } from '../content/schemas';
import { openDatabase, type AppDatabase } from '../db/connection';
import { migrateDatabase } from '../db/migrate';
import { attemptQuestions, attempts, sessions, users } from '../db/schema';
import { createTestDatabase } from '../db/test-database';
import type { AttemptDto } from './dto';
import type { AttemptQuestionRow, AttemptRow } from './attempt-store';
import type { QuizDeps } from './types';

export { failureOf } from '../auth/test-support';
// The database stays inside src/server, so tests of the app layer get theirs from here.
export { createTestDatabase };

export const START = Date.UTC(2026, 10, 11, 10, 0, 0);
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

// The real exam's domains and weights, in blueprint order. Each has one topic, `<domain>-topic`.
const DOMAINS = [
    { slug: 'development', title: 'Development', weightPercent: 32 },
    { slug: 'security', title: 'Security', weightPercent: 26 },
    { slug: 'deployment', title: 'Deployment', weightPercent: 24 },
    { slug: 'troubleshooting', title: 'Troubleshooting', weightPercent: 18 },
];

export const topicOf = (domainSlug: string): string => `${domainSlug}-topic`;

const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'];

// Questions alternate between `single` and `multi`, and the correct options move around, so no test can pass by
// luck of the authoring order. Every explanation names its question, so a leak can be found in serialized output.
const questionOf = (domainSlug: string, index: number): Question => {
    const key = `${domainSlug}-${index}`;
    const isMulti = index % 2 === 1;
    const correct = isMulti ? [OPTION_IDS[index % 5], OPTION_IDS[(index + 1) % 5]] : [OPTION_IDS[index % 4]];
    return single({
        key,
        topicSlug: topicOf(domainSlug),
        questionType: isMulti ? 'multi' : 'single',
        prompt: `Prompt of ${key}`,
        explanation: `Explanation of ${key}`,
        options: OPTION_IDS.slice(0, isMulti ? 5 : 4).map((id) => ({
            id,
            content: `${key} option ${id}`,
            isCorrect: correct.includes(id),
        })),
    });
};

// A catalog with the four exam domains, holding as many questions in each as asked for, in that order. `edit` changes
// every question, to stand for the same bank after someone rewrote it.
export const catalogOf = (
    questionsPerDomain: readonly number[],
    edit: (question: Question) => Question = (question) => question,
): Catalog => {
    const content = baseContent();
    content.blueprint.domains = DOMAINS.map((domain, index) => ({
        ...domain,
        sortOrder: index + 1,
        taskStatements: [],
    }));
    content.structure.domains = DOMAINS.map((domain) => ({
        slug: domain.slug,
        description: `${domain.title} domain.`,
        topics: [
            {
                slug: topicOf(domain.slug),
                title: `${domain.title} topic`,
                description: 'A topic.',
                lessons: [
                    {
                        slug: 'lesson',
                        title: 'Lesson',
                        summary: 'A lesson.',
                        awsDocsUrl: 'https://docs.aws.amazon.com/lesson',
                    },
                ],
            },
        ],
    }));
    content.lessonBodies = Object.fromEntries(
        DOMAINS.map((domain) => [`${topicOf(domain.slug)}/lesson`, 'Lesson.\n\n## Part\n']),
    );
    content.questions = DOMAINS.flatMap((domain, index) =>
        Array.from({ length: questionsPerDomain[index] ?? 0 }, (_, number) => edit(questionOf(domain.slug, number))),
    );
    return buildCatalog(content);
};

// A seeded generator (mulberry32), so tests of randomness give the same numbers on every run.
export const seededRandom = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), state | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
};

export const USER_ID = 'user-1';
export const OTHER_USER_ID = 'user-2';

export const addUser = (db: AppDatabase, id: string = USER_ID): string => {
    db.insert(users)
        .values({ id, email: `${id}@example.com`, name: id, passwordHash: 'hash', createdAt: START })
        .run();
    return id;
};

// A memory database with two users, ten questions in each domain, a clock that stands still and a seeded random
// source.
export const createTestQuizDeps = (overrides: Partial<QuizDeps> = {}): QuizDeps => {
    const db = overrides.db ?? createTestDatabase();
    addUser(db, USER_ID);
    addUser(db, OTHER_USER_ID);
    return { db, catalog: catalogOf([10, 10, 10, 10]), now: () => START, random: seededRandom(7), ...overrides };
};

// A clock the test moves, for attempts that cross a deadline.
export const fakeClock = (start: number = START): { now: () => number; set: (time: number) => void } => {
    let time = start;
    return {
        now: () => time,
        set: (next) => {
            time = next;
        },
    };
};

export const storedAttempt = (db: AppDatabase, attemptId: string): AttemptRow => {
    const attempt = db.select().from(attempts).where(eq(attempts.id, attemptId)).get();
    if (!attempt) throw new Error(`No attempt ${attemptId}`);
    return attempt;
};

export const storedAttempts = (db: AppDatabase): AttemptRow[] => db.select().from(attempts).all();

// Everything an action could change, as one string, to compare before and after.
export const storedState = (db: AppDatabase): string =>
    JSON.stringify([users, sessions, attempts, attemptQuestions].map((table) => db.select().from(table).all()));

export const storedQuestions = (db: AppDatabase, attemptId: string): AttemptQuestionRow[] =>
    db.select().from(attemptQuestions).where(eq(attemptQuestions.attemptId, attemptId)).all();

export const questionKeysOf = (attempt: AttemptDto): string[] => attempt.questions.map(({ question }) => question.key);

const optionsOf = (catalog: Catalog, questionKey: string): readonly { id: string; isCorrect: boolean }[] => {
    const question = catalog.questions.find((candidate) => candidate.key === questionKey);
    if (!question) throw new Error(`No question ${questionKey}`);
    return question.options;
};

export const correctIds = (catalog: Catalog, questionKey: string): string[] =>
    optionsOf(catalog, questionKey)
        .filter((option) => option.isCorrect)
        .map((option) => option.id);

// `count` options that are wrong, for a selection that is not correct but fits the question.
export const wrongIds = (catalog: Catalog, questionKey: string, count = 1): string[] =>
    optionsOf(catalog, questionKey)
        .filter((option) => !option.isCorrect)
        .slice(0, count)
        .map((option) => option.id);

// Two connections to one database file, as two processes would have, and a function that removes the file.
export const createSharedDatabaseFile = (): { first: AppDatabase; second: AppDatabase; cleanup: () => void } => {
    const directory = mkdtempSync(path.join(tmpdir(), 'quiz-test-'));
    const filename = path.join(directory, 'app.sqlite');
    const first = openDatabase(filename);
    migrateDatabase(first);
    const second = openDatabase(filename);
    return {
        first,
        second,
        cleanup: () => {
            first.$client.close();
            second.$client.close();
            rmSync(directory, { recursive: true, force: true });
        },
    };
};
