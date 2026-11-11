import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    UserEntity,
} from '../../entities';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import {
    correctOptionIds,
    createAnswer,
    createAttempt,
    createDomainWithQuestions,
    createExam,
    createUser,
} from '../../test-utils/fixtures';
import { createExpiryService, createResultBuilder } from '../../test-utils/services';
import { GetQuizAttemptService } from './get-quiz-attempt.service';

const STARTED_AT = new Date('2026-11-11T10:00:00.000Z');

describe('GetQuizAttemptService', () => {
    let dataSource: DataSource;
    let service: GetQuizAttemptService;
    let user: UserEntity;
    let questions: QuestionEntity[];

    const complete = (attemptId: string): Promise<unknown> =>
        dataSource.getRepository(QuizAttemptEntity).update(
            { id: attemptId },
            { status: 'completed', finishReason: 'manual', finishedAt: new Date('2026-11-11T10:01:00.000Z') },
        );

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-11T10:01:00.000Z'));
        dataSource = await createTestDataSource();
        service = new GetQuizAttemptService(
            dataSource.getRepository(QuizAttemptEntity),
            dataSource.getRepository(QuizAttemptQuestionEntity),
            dataSource.getRepository(QuestionEntity),
            dataSource.getRepository(QuestionOptionEntity),
            dataSource.getRepository(QuizAttemptAnswerEntity),
            dataSource.getRepository(QuizAttemptAnswerOptionEntity),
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

    it('withholds feedback for an in-progress exam', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        await createAnswer(dataSource, attempt.id, questions[0], correctOptionIds(questions[0]));

        const response = await service.execute(user.id, attempt.id);

        expect(response.answers).toEqual([{
            questionId: questions[0].id,
            selectedOptionIds: correctOptionIds(questions[0]),
            feedbackWithheld: true,
        }]);
        expect(response.result).toBeNull();
        expect(response.attempt).toMatchObject({
            timeLimitSeconds: 240,
            expiresAt: '2026-11-11T10:04:00.000Z',
            finishReason: null,
        });
        expect(response.serverTime).toBe('2026-11-11T10:01:00.000Z');
    });

    it('reveals feedback and includes the result once an exam is completed', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        await createAnswer(dataSource, attempt.id, questions[0], correctOptionIds(questions[0]));
        await complete(attempt.id);

        const response = await service.execute(user.id, attempt.id);

        expect(response.answers[0]).toMatchObject({
            feedbackWithheld: false,
            isCorrect: true,
            scoreAwarded: 1,
            correctOptionIds: correctOptionIds(questions[0]),
            explanation: questions[0].explanation,
        });
        expect(response.result?.summary).toMatchObject({ correctCount: 1, answeredCount: 1, scorePercent: 50 });
        expect(response.attempt.finishReason).toBe('manual');
    });

    it('shows feedback for in-progress topic attempts', async () => {
        const attempt = await createAttempt(dataSource, {
            userId: user.id,
            questions,
            mode: 'topic',
            topicId: questions[0].topicId,
        });
        await createAnswer(dataSource, attempt.id, questions[0], correctOptionIds(questions[0]));

        const response = await service.execute(user.id, attempt.id);

        expect(response.answers[0]).toMatchObject({ feedbackWithheld: false, isCorrect: true });
        expect(response.attempt).toMatchObject({ timeLimitSeconds: null, expiresAt: null });
        expect(response.result).toBeNull();
    });

    it('finalizes an exam whose deadline passed and returns its result', async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        vi.setSystemTime(new Date('2026-11-11T11:00:00.000Z'));

        const response = await service.execute(user.id, attempt.id);

        expect(response.attempt).toMatchObject({
            status: 'completed',
            finishReason: 'expired',
            finishedAt: '2026-11-11T10:04:00.000Z',
        });
        expect(response.result?.attempt.finishReason).toBe('expired');
    });

    it("returns 404 for another user's attempt", async () => {
        const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
        const otherUser = await createUser(dataSource, 'other@example.com');

        await expect(service.execute(otherUser.id, attempt.id)).rejects.toBeInstanceOf(NotFoundException);
    });
});
