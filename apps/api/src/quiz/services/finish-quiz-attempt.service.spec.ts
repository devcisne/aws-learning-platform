import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionEntity, QuizAttemptEntity, UserEntity } from '../../entities';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import { createAttempt, createDomainWithQuestions, createExam, createUser } from '../../test-utils/fixtures';
import { createExpiryService, createResultBuilder } from '../../test-utils/services';
import { FinishQuizAttemptService } from './finish-quiz-attempt.service';

const STARTED_AT = new Date('2026-11-11T10:00:00.000Z');

describe('FinishQuizAttemptService', () => {
    let dataSource: DataSource;
    let service: FinishQuizAttemptService;
    let user: UserEntity;
    let questions: QuestionEntity[];

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(STARTED_AT);
        dataSource = await createTestDataSource();
        service = new FinishQuizAttemptService(
            dataSource.getRepository(QuizAttemptEntity),
            createExpiryService(dataSource),
            createResultBuilder(dataSource),
        );
        user = await createUser(dataSource);
        const exam = await createExam(dataSource);
        ({ questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development', weightPercent: 32, sortOrder: 0, singleQuestions: 2,
        }));
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    it('records a manual finish before the deadline', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        vi.setSystemTime(new Date('2026-11-11T10:01:30.000Z'));

        const result = await service.execute(user.id, attempt.id);

        expect(result.attempt).toMatchObject({
            status: 'completed',
            finishReason: 'manual',
            finishedAt: '2026-11-11T10:01:30.000Z',
        });
        expect(result.summary.domainBreakdown).toHaveLength(1);
        expect(result.review).toHaveLength(2);
    });

    it('finishes an exam past its deadline as expired with a 200 result', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        vi.setSystemTime(new Date('2026-11-11T10:30:00.000Z'));

        const result = await service.execute(user.id, attempt.id);

        expect(result.attempt).toMatchObject({
            status: 'completed',
            finishReason: 'expired',
            finishedAt: '2026-11-11T10:04:00.000Z',
        });
        expect(result.summary.scorePercent).toBe(0);
    });

    it('records an expired finish when the client auto-finishes at the deadline, inside the grace window', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        vi.setSystemTime(new Date('2026-11-11T10:04:01.000Z'));

        const result = await service.execute(user.id, attempt.id);

        expect(result.attempt).toMatchObject({
            status: 'completed',
            finishReason: 'expired',
            finishedAt: '2026-11-11T10:04:00.000Z',
        });
    });

    it('rejects finishing twice with 409', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        await service.execute(user.id, attempt.id);

        await expect(service.execute(user.id, attempt.id)).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects finishing an attempt that already expired and was finalized with 409', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        vi.setSystemTime(new Date('2026-11-11T10:30:00.000Z'));
        await createExpiryService(dataSource).finalizeExpiredForUser(user.id);

        await expect(service.execute(user.id, attempt.id)).rejects.toBeInstanceOf(ConflictException);
    });

    it("returns 404 for another user's attempt", async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        const otherUser = await createUser(dataSource, 'other@example.com');

        await expect(service.execute(otherUser.id, attempt.id)).rejects.toBeInstanceOf(NotFoundException);
    });
});
