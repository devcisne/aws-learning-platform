import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuizAttemptAnswerEntity, QuizAttemptEntity } from '../entities';
import { createTestDataSource } from '../test-utils/create-test-data-source';
import {
    correctOptionIds,
    createAnswer,
    createAttempt,
    createDomainWithQuestions,
    createExam,
    createUser,
} from '../test-utils/fixtures';
import { createExpiryService } from '../test-utils/services';
import { ProgressService } from './progress.service';

describe('ProgressService', () => {
    let dataSource: DataSource;
    let service: ProgressService;

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-11T10:00:00.000Z'));
        dataSource = await createTestDataSource();
        service = new ProgressService(
            dataSource.getRepository(QuizAttemptEntity),
            dataSource.getRepository(QuizAttemptAnswerEntity),
            createExpiryService(dataSource),
        );
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    it('counts an abandoned exam as completed once its deadline has passed', async () => {
        const user = await createUser(dataSource);
        const exam = await createExam(dataSource);
        const { questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development', weightPercent: 32, sortOrder: 0, singleQuestions: 2,
        });
        const attempt = await createAttempt(dataSource, { userId: user.id, questions });
        await createAnswer(dataSource, attempt.id, questions[0], correctOptionIds(questions[0]));

        expect((await service.getMeProgress(user.id)).summary.attemptsCompleted).toBe(0);

        vi.setSystemTime(new Date('2026-11-11T12:00:00.000Z'));
        const progress = await service.getMeProgress(user.id);

        expect(progress.summary).toMatchObject({ attemptsCompleted: 1, questionsAnswered: 1, correctAnswers: 1 });
        expect(progress.recentAttempts[0]).toMatchObject({
            attemptId: attempt.id,
            mode: 'exam',
            finishedAt: '2026-11-11T10:04:00.000Z',
        });
    });
});
