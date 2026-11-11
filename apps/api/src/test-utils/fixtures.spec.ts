import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QuestionEntity, QuizAttemptEntity } from '../entities';
import { createTestDataSource } from './create-test-data-source';
import { createDomainWithQuestions, createExam, createUser } from './fixtures';

describe('test fixtures', () => {
    let dataSource: DataSource;

    beforeEach(async () => {
        dataSource = await createTestDataSource();
    });

    afterEach(async () => {
        await dataSource.destroy();
    });

    it('builds an exam with weighted domains, questions, and options', async () => {
        const exam = await createExam(dataSource);
        const { domain, questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development',
            weightPercent: 32,
            sortOrder: 0,
            singleQuestions: 2,
            multiQuestions: 1,
        });

        const stored = await dataSource.getRepository(QuestionEntity).find({
            where: { topic: { domainId: domain.id } },
            relations: { options: true },
        });

        expect(stored).toHaveLength(3);
        expect(questions.map((question) => question.options.length).sort()).toEqual([4, 4, 5]);
        expect(stored.every((question) => question.options.some((option) => option.isCorrect))).toBe(true);
    });

    it('persists the new nullable attempt timing columns', async () => {
        const user = await createUser(dataSource);
        const attempt = await dataSource.getRepository(QuizAttemptEntity).save({
            userId: user.id,
            mode: 'exam',
            topicId: null,
            status: 'in_progress',
            totalQuestions: 1,
            startedAt: new Date('2026-01-01T10:00:00.000Z'),
            finishedAt: null,
            timeLimitSeconds: 120,
            expiresAt: new Date('2026-01-01T10:02:00.000Z'),
            finishReason: null,
        });

        const reloaded = await dataSource.getRepository(QuizAttemptEntity).findOneByOrFail({ id: attempt.id });
        expect(reloaded.timeLimitSeconds).toBe(120);
        expect(reloaded.expiresAt?.toISOString()).toBe('2026-01-01T10:02:00.000Z');
        expect(reloaded.finishReason).toBeNull();
    });
});
