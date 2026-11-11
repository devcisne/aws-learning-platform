import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionEntity, QuizAttemptEntity, UserEntity } from '../../entities';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import { createAttempt, createDomainWithQuestions, createExam, createUser } from '../../test-utils/fixtures';
import { QuizAttemptExpiryService } from './quiz-attempt-expiry.service';

const STARTED_AT = new Date('2026-11-11T10:00:00.000Z');
// One question -> 120 s limit -> deadline 10:02:00, grace until 10:02:05.
const DEADLINE = '2026-11-11T10:02:00.000Z';

describe('QuizAttemptExpiryService', () => {
    let dataSource: DataSource;
    let service: QuizAttemptExpiryService;
    let user: UserEntity;
    let questions: QuestionEntity[];

    const reload = (id: string): Promise<QuizAttemptEntity> =>
        dataSource.getRepository(QuizAttemptEntity).findOneByOrFail({ id });

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        dataSource = await createTestDataSource();
        service = new QuizAttemptExpiryService(dataSource.getRepository(QuizAttemptEntity));
        user = await createUser(dataSource);
        const exam = await createExam(dataSource);
        ({ questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development',
            weightPercent: 32,
            sortOrder: 0,
            singleQuestions: 1,
        }));
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    describe('finalizeIfExpired', () => {
        it('leaves an exam attempt alone within the grace window', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            vi.setSystemTime(new Date('2026-11-11T10:02:04.000Z'));

            const result = await service.finalizeIfExpired(attempt);

            expect(result.status).toBe('in_progress');
            expect((await reload(attempt.id)).status).toBe('in_progress');
        });

        it('completes an exam attempt past the grace window as expired at its deadline', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            vi.setSystemTime(new Date('2026-11-11T10:02:06.000Z'));

            const result = await service.finalizeIfExpired(attempt);
            const stored = await reload(attempt.id);

            for (const entity of [result, stored]) {
                expect(entity.status).toBe('completed');
                expect(entity.finishReason).toBe('expired');
                expect(entity.finishedAt?.toISOString()).toBe(DEADLINE);
            }
        });

        it('never finalizes untimed attempts', async () => {
            const attempt = await createAttempt(dataSource, {
                userId: user.id,
                questions,
                mode: 'mixed',
                startedAt: STARTED_AT,
            });
            vi.setSystemTime(new Date('2026-11-12T10:00:00.000Z'));

            const result = await service.finalizeIfExpired(attempt);

            expect(result.status).toBe('in_progress');
            expect((await reload(attempt.id)).finishReason).toBeNull();
        });

        it('does not overwrite an attempt that was finished concurrently', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            const staleCopy = await reload(attempt.id);
            await dataSource.getRepository(QuizAttemptEntity).update(
                { id: attempt.id },
                { status: 'completed', finishReason: 'manual', finishedAt: new Date('2026-11-11T10:01:00.000Z') },
            );
            vi.setSystemTime(new Date('2026-11-11T10:03:00.000Z'));

            const result = await service.finalizeIfExpired(staleCopy);
            const stored = await reload(attempt.id);

            expect(result.finishReason).toBe('manual');
            expect(stored.finishReason).toBe('manual');
            expect(stored.finishedAt?.toISOString()).toBe('2026-11-11T10:01:00.000Z');
        });
    });

    describe('finalizeExpiredForUser', () => {
        it("finalizes only the user's expired exam attempts", async () => {
            const otherUser = await createUser(dataSource, 'other@example.com');
            const expired = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            const stillRunning = await createAttempt(dataSource, {
                userId: user.id,
                questions,
                startedAt: new Date('2026-11-11T10:02:00.000Z'),
            });
            const untimed = await createAttempt(dataSource, {
                userId: user.id,
                questions,
                mode: 'mixed',
                startedAt: STARTED_AT,
            });
            const otherUsersExpired = await createAttempt(dataSource, {
                userId: otherUser.id,
                questions,
                startedAt: STARTED_AT,
            });
            vi.setSystemTime(new Date('2026-11-11T10:03:00.000Z'));

            await service.finalizeExpiredForUser(user.id);

            const expiredStored = await reload(expired.id);
            expect(expiredStored.status).toBe('completed');
            expect(expiredStored.finishReason).toBe('expired');
            expect(expiredStored.finishedAt?.toISOString()).toBe(DEADLINE);
            expect((await reload(stillRunning.id)).status).toBe('in_progress');
            expect((await reload(untimed.id)).status).toBe('in_progress');
            expect((await reload(otherUsersExpired.id)).status).toBe('in_progress');
        });
    });
});
