import { BadRequestException, ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    UserEntity,
} from '../../entities';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import {
    correctOptionIds,
    createAttempt,
    createDomainWithQuestions,
    createExam,
    createUser,
    incorrectOptionIds,
} from '../../test-utils/fixtures';
import { createExpiryService } from '../../test-utils/services';
import { SubmitQuizAttemptAnswerService } from './submit-quiz-attempt-answer.service';

const STARTED_AT = new Date('2026-11-11T10:00:00.000Z');
// Two questions -> 240 s -> deadline 10:04:00.
const DEADLINE = new Date('2026-11-11T10:04:00.000Z');

describe('SubmitQuizAttemptAnswerService', () => {
    let dataSource: DataSource;
    let service: SubmitQuizAttemptAnswerService;
    let user: UserEntity;
    let questions: QuestionEntity[];

    const storedAnswer = (attemptId: string, questionId: string): Promise<QuizAttemptAnswerEntity> =>
        dataSource.getRepository(QuizAttemptAnswerEntity).findOneOrFail({
            where: { attemptId, questionId },
            relations: { selectedOptions: true },
        });

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-11T10:01:00.000Z'));
        dataSource = await createTestDataSource();
        service = new SubmitQuizAttemptAnswerService(
            dataSource.getRepository(QuizAttemptEntity),
            dataSource.getRepository(QuestionEntity),
            dataSource.getRepository(QuestionOptionEntity),
            dataSource.getRepository(QuizAttemptQuestionEntity),
            dataSource.getRepository(QuizAttemptAnswerEntity),
            createExpiryService(dataSource),
        );
        user = await createUser(dataSource);
        const exam = await createExam(dataSource);
        ({ questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development', weightPercent: 32, sortOrder: 0, singleQuestions: 1, multiQuestions: 1,
        }));
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    describe('exam attempts', () => {
        it('withholds correctness, correct options, and explanation', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });

            const response = await service.execute(user.id, attempt.id, {
                questionId: questions[0].id,
                selectedOptionIds: correctOptionIds(questions[0]),
            });

            expect(response).toEqual({
                attemptId: attempt.id,
                questionId: questions[0].id,
                selectedOptionIds: correctOptionIds(questions[0]),
                feedbackWithheld: true,
                progress: { answeredCount: 1, totalQuestions: 2 },
            });
            expect((await storedAnswer(attempt.id, questions[0].id)).isCorrect).toBe(true);
        });

        it('replaces a previous answer and re-scores it', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            const [single] = questions;
            await service.execute(user.id, attempt.id, {
                questionId: single.id,
                selectedOptionIds: correctOptionIds(single),
            });

            const response = await service.execute(user.id, attempt.id, {
                questionId: single.id,
                selectedOptionIds: incorrectOptionIds(single, 1),
            });

            const stored = await storedAnswer(attempt.id, single.id);
            expect(response.progress.answeredCount).toBe(1);
            expect(stored.isCorrect).toBe(false);
            expect(stored.scoreAwarded).toBe(0);
            expect(stored.selectedOptions.map((option) => option.optionId)).toEqual(incorrectOptionIds(single, 1));
            expect(await dataSource.getRepository(QuizAttemptAnswerEntity).count()).toBe(1);
        });

        it('still validates the selection count when changing an answer', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            const [, multi] = questions;
            await service.execute(user.id, attempt.id, {
                questionId: multi.id,
                selectedOptionIds: correctOptionIds(multi),
            });

            await expect(service.execute(user.id, attempt.id, {
                questionId: multi.id,
                selectedOptionIds: correctOptionIds(multi).slice(0, 1),
            })).rejects.toBeInstanceOf(BadRequestException);
            expect((await storedAnswer(attempt.id, multi.id)).isCorrect).toBe(true);
        });

        it('accepts an answer within the grace window', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            vi.setSystemTime(new Date(DEADLINE.getTime() + 3000));

            const response = await service.execute(user.id, attempt.id, {
                questionId: questions[0].id,
                selectedOptionIds: correctOptionIds(questions[0]),
            });

            expect(response.progress.answeredCount).toBe(1);
        });

        it('rejects an answer after the grace window and finalizes the attempt', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, startedAt: STARTED_AT });
            vi.setSystemTime(new Date(DEADLINE.getTime() + 6000));

            await expect(service.execute(user.id, attempt.id, {
                questionId: questions[0].id,
                selectedOptionIds: correctOptionIds(questions[0]),
            })).rejects.toBeInstanceOf(ConflictException);

            const stored = await dataSource.getRepository(QuizAttemptEntity).findOneByOrFail({ id: attempt.id });
            expect(stored.status).toBe('completed');
            expect(stored.finishReason).toBe('expired');
            expect(await dataSource.getRepository(QuizAttemptAnswerEntity).count()).toBe(0);
        });
    });

    describe('topic and mixed attempts', () => {
        it('returns immediate feedback', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, mode: 'mixed' });

            const response = await service.execute(user.id, attempt.id, {
                questionId: questions[0].id,
                selectedOptionIds: correctOptionIds(questions[0]),
            });

            expect(response).toMatchObject({
                feedbackWithheld: false,
                isCorrect: true,
                scoreAwarded: 1,
                correctOptionIds: correctOptionIds(questions[0]),
                explanation: questions[0].explanation,
            });
        });

        it('rejects a duplicate answer with 409', async () => {
            const attempt = await createAttempt(dataSource, { userId: user.id, questions, mode: 'mixed' });
            const request = { questionId: questions[0].id, selectedOptionIds: correctOptionIds(questions[0]) };
            await service.execute(user.id, attempt.id, request);

            await expect(service.execute(user.id, attempt.id, request)).rejects.toBeInstanceOf(ConflictException);
        });
    });
});
