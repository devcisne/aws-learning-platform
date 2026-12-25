import { eq } from 'drizzle-orm';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from './connection';
import { attemptQuestions, attempts, sessions, users, type QuestionSnapshot } from './schema';
import { createTestDatabase } from './test-database';

const aUser = (id: string, email = `${id}@example.com`): typeof users.$inferInsert => ({
    id,
    email,
    name: id,
    passwordHash: 'hash',
    createdAt: 1_700_000_000_000,
});

const anAttempt = (id: string, userId: string): typeof attempts.$inferInsert => ({
    id,
    userId,
    mode: 'mixed',
    status: 'in_progress',
    totalQuestions: 1,
    startedAt: 1_700_000_000_000,
});

const aSnapshot: QuestionSnapshot = {
    key: 'iam-roles-001',
    prompt: 'Which entity should an EC2 instance use to call AWS APIs?',
    questionType: 'single',
    difficulty: 'medium',
    tags: ['iam', 'roles'],
    explanation: 'Roles give temporary credentials.',
    options: [
        { id: 'c', content: 'An IAM role', isCorrect: true },
        { id: 'a', content: 'Root access keys', isCorrect: false },
    ],
    topic: { slug: 'iam', title: 'IAM' },
    domain: { slug: 'security', title: 'Security', sortOrder: 2 },
};

const aQuestionRow = (
    attemptId: string,
    position: number,
    questionKey: string,
): typeof attemptQuestions.$inferInsert => ({
    attemptId,
    position,
    questionKey,
    topicSlug: 'iam',
    domainSlug: 'security',
    snapshot: { ...aSnapshot, key: questionKey },
});

describe('database constraints', () => {
    let db: AppDatabase;

    beforeEach(() => {
        db = createTestDatabase();
    });

    describe('unique constraints', () => {
        it('rejects a second user with the same email', () => {
            db.insert(users).values(aUser('u1', 'same@example.com')).run();

            expect(() => db.insert(users).values(aUser('u2', 'same@example.com')).run()).toThrow(/UNIQUE/);
        });

        it('rejects the same question twice in one attempt, but allows it in another attempt', () => {
            db.insert(users).values(aUser('u1')).run();
            db.insert(attempts)
                .values([anAttempt('a1', 'u1'), anAttempt('a2', 'u1')])
                .run();
            db.insert(attemptQuestions)
                .values(aQuestionRow('a1', 0, 'q1'))
                .run();

            expect(() =>
                db
                    .insert(attemptQuestions)
                    .values(aQuestionRow('a1', 1, 'q1'))
                    .run(),
            ).toThrow(/UNIQUE/);
            expect(() =>
                db
                    .insert(attemptQuestions)
                    .values(aQuestionRow('a2', 0, 'q1'))
                    .run(),
            ).not.toThrow();
        });

        it('rejects two questions at the same position of an attempt', () => {
            db.insert(users).values(aUser('u1')).run();
            db.insert(attempts).values(anAttempt('a1', 'u1')).run();
            db.insert(attemptQuestions)
                .values(aQuestionRow('a1', 0, 'q1'))
                .run();

            expect(() =>
                db
                    .insert(attemptQuestions)
                    .values(aQuestionRow('a1', 0, 'q2'))
                    .run(),
            ).toThrow(/UNIQUE/);
        });
    });

    describe('check constraints', () => {
        beforeEach(() => {
            db.insert(users).values(aUser('u1')).run();
        });

        it.each([
            ['mode', { mode: 'practice' }],
            ['status', { status: 'abandoned' }],
            ['finish reason', { finishReason: 'timeout' }],
        ])('rejects an unknown %s', (_name, override) => {
            // The enum on the column only constrains TypeScript, so the cast is what lets bad data reach SQLite.
            const bad = { ...anAttempt('a1', 'u1'), ...override } as typeof attempts.$inferInsert;

            expect(() => db.insert(attempts).values(bad).run()).toThrow(/CHECK/);
        });

        it('accepts every allowed value, and no finish reason while in progress', () => {
            db.insert(attempts)
                .values([
                    { ...anAttempt('a1', 'u1'), mode: 'topic', topicSlug: 'iam' },
                    { ...anAttempt('a2', 'u1'), mode: 'exam', timeLimitSeconds: 7800, expiresAt: 1_700_007_800_000 },
                    { ...anAttempt('a3', 'u1'), status: 'completed', finishedAt: 1, finishReason: 'manual' },
                    { ...anAttempt('a4', 'u1'), status: 'completed', finishedAt: 1, finishReason: 'expired' },
                ])
                .run();

            expect(db.select().from(attempts).all()).toHaveLength(4);
        });
    });

    describe('foreign keys', () => {
        it('rejects a session, an attempt and an attempt question whose parent does not exist', () => {
            expect(() =>
                db.insert(sessions).values({ tokenHash: 't', userId: 'nobody', expiresAt: 2, createdAt: 1 }).run(),
            ).toThrow(/FOREIGN KEY/);
            expect(() => db.insert(attempts).values(anAttempt('a1', 'nobody')).run()).toThrow(/FOREIGN KEY/);
            expect(() =>
                db
                    .insert(attemptQuestions)
                    .values(aQuestionRow('nope', 0, 'q1'))
                    .run(),
            ).toThrow(/FOREIGN KEY/);
        });

        it('deletes sessions, attempts and their questions with the user, and keeps other users', () => {
            db.insert(users)
                .values([aUser('u1'), aUser('u2')])
                .run();
            db.insert(sessions)
                .values([
                    { tokenHash: 't1', userId: 'u1', expiresAt: 2, createdAt: 1 },
                    { tokenHash: 't2', userId: 'u2', expiresAt: 2, createdAt: 1 },
                ])
                .run();
            db.insert(attempts)
                .values([anAttempt('a1', 'u1'), anAttempt('a2', 'u2')])
                .run();
            db.insert(attemptQuestions)
                .values([aQuestionRow('a1', 0, 'q1'), aQuestionRow('a2', 0, 'q1')])
                .run();

            db.delete(users).where(eq(users.id, 'u1')).run();

            expect(
                db
                    .select()
                    .from(sessions)
                    .all()
                    .map((row) => row.tokenHash),
            ).toEqual(['t2']);
            expect(
                db
                    .select()
                    .from(attempts)
                    .all()
                    .map((row) => row.id),
            ).toEqual(['a2']);
            expect(
                db
                    .select()
                    .from(attemptQuestions)
                    .all()
                    .map((row) => row.attemptId),
            ).toEqual(['a2']);
        });

        it('deletes the questions of a deleted attempt only', () => {
            db.insert(users).values(aUser('u1')).run();
            db.insert(attempts)
                .values([anAttempt('a1', 'u1'), anAttempt('a2', 'u1')])
                .run();
            db.insert(attemptQuestions)
                .values([aQuestionRow('a1', 0, 'q1'), aQuestionRow('a2', 0, 'q1')])
                .run();

            db.delete(attempts).where(eq(attempts.id, 'a1')).run();

            expect(
                db
                    .select()
                    .from(attemptQuestions)
                    .all()
                    .map((row) => row.attemptId),
            ).toEqual(['a2']);
        });
    });

    describe('stored values', () => {
        it('returns the snapshot, the answer and millisecond timestamps exactly as stored', () => {
            // Past 2^31, so a value truncated to 32 bits or turned into a date string would not survive.
            const answeredAt = 1_893_456_789_123;
            db.insert(users).values(aUser('u1')).run();
            db.insert(attempts).values(anAttempt('a1', 'u1')).run();
            db.insert(attemptQuestions)
                .values({
                    ...aQuestionRow('a1', 0, 'iam-roles-001'),
                    snapshot: aSnapshot,
                    selectedOptionIds: ['c'],
                    isCorrect: true,
                    answeredAt,
                })
                .run();

            const [row] = db.select().from(attemptQuestions).all();

            expect(row?.snapshot).toEqual(aSnapshot);
            expect(row?.selectedOptionIds).toEqual(['c']);
            expect(row?.isCorrect).toBe(true);
            expect(row?.answeredAt).toBe(answeredAt);
        });

        it('keeps an unanswered question distinct from an incorrect one', () => {
            db.insert(users).values(aUser('u1')).run();
            db.insert(attempts).values(anAttempt('a1', 'u1')).run();
            db.insert(attemptQuestions)
                .values([
                    aQuestionRow('a1', 0, 'unanswered'),
                    { ...aQuestionRow('a1', 1, 'wrong'), selectedOptionIds: ['a'], isCorrect: false, answeredAt: 1 },
                ])
                .run();

            const rows = db.select().from(attemptQuestions).orderBy(attemptQuestions.position).all();

            expect(rows.map((row) => row.isCorrect)).toEqual([null, false]);
            expect(rows.map((row) => row.selectedOptionIds)).toEqual([null, ['a']]);
        });
    });
});

type Column = { name: string; type: string; notNull: boolean; primaryKeyPosition: number };
type ForeignKey = { from: string[]; table: string; to: string[]; onDelete: string };
type Index = { name: string; unique: boolean; columns: string[] };
type TableShape = { columns: Column[]; foreignKeys: ForeignKey[]; indexes: Index[]; checks: string[] };

const byName = <T extends { name: string }>(items: T[]): T[] => [...items].sort((a, b) => a.name.localeCompare(b.name));

// What the migration actually created, read back from SQLite.
const shapeInDatabase = (db: AppDatabase, tableName: string): TableShape => {
    const all = <T>(statement: string): T[] => db.$client.prepare(statement).all() as T[];
    const columns = all<{ name: string; type: string; notnull: number; pk: number }>(
        `PRAGMA table_info("${tableName}")`,
    );
    const foreignKeys = all<{ id: number; table: string; from: string; to: string; on_delete: string }>(
        `PRAGMA foreign_key_list("${tableName}")`,
    );
    // Origin "c" is an index created with CREATE INDEX; primary keys have their own origin.
    const indexes = all<{ name: string; unique: number; origin: string }>(`PRAGMA index_list("${tableName}")`)
        .filter((index) => index.origin === 'c')
        .map((index) => ({
            name: index.name,
            unique: index.unique === 1,
            columns: all<{ name: string }>(`PRAGMA index_info("${index.name}")`).map((column) => column.name),
        }));
    const createSql = db.$client.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(tableName) as {
        sql: string;
    };

    return {
        columns: byName(
            columns.map((column) => ({
                name: column.name,
                type: column.type.toLowerCase(),
                notNull: column.notnull === 1,
                primaryKeyPosition: column.pk,
            })),
        ),
        foreignKeys: foreignKeys.map((key) => ({
            from: [key.from],
            table: key.table,
            to: [key.to],
            onDelete: key.on_delete.toLowerCase(),
        })),
        indexes: byName(indexes),
        checks: [...createSql.sql.matchAll(/CONSTRAINT [`"]?(\w+)[`"]? CHECK/g)].map((match) => match[1] ?? '').sort(),
    };
};

// What schema.ts declares.
const shapeInSchema = (table: SQLiteTable): TableShape => {
    const config = getTableConfig(table);
    const primaryKey = config.primaryKeys.flatMap((key) => key.columns.map((column) => column.name));
    const columns = config.columns.map((column) => ({
        name: column.name,
        type: column.getSQLType(),
        notNull: column.notNull,
        primaryKeyPosition: column.primary ? 1 : primaryKey.indexOf(column.name) + 1,
    }));
    return {
        columns: byName(columns),
        foreignKeys: config.foreignKeys.map((key) => {
            const reference = key.reference();
            return {
                from: reference.columns.map((column) => column.name),
                table: getTableConfig(reference.foreignTable).name,
                to: reference.foreignColumns.map((column) => column.name),
                onDelete: key.onDelete ?? 'no action',
            };
        }),
        indexes: byName(
            config.indexes.map(({ config: index }) => ({
                name: index.name,
                unique: index.unique,
                columns: index.columns.map((column) => ('name' in column ? column.name : '')),
            })),
        ),
        checks: config.checks.map((constraint) => constraint.name).sort(),
    };
};

describe('schema.ts and the migration', () => {
    const db = createTestDatabase();

    it.each([
        ['users', users],
        ['sessions', sessions],
        ['attempts', attempts],
        ['attempt_questions', attemptQuestions],
    ])('agree on the shape of %s', (name, table) => {
        expect(shapeInDatabase(db, name)).toEqual(shapeInSchema(table));
    });

    it('create no tables that schema.ts does not declare', () => {
        const names = db.$client
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
            .all()
            .map((row) => (row as { name: string }).name)
            .sort();

        expect(names).toEqual(['__drizzle_migrations', 'attempt_questions', 'attempts', 'sessions', 'users']);
    });
});
