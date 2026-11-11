import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
} from '../../entities';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import {
    correctOptionIds,
    createAnswer,
    createAttempt,
    createDomainWithQuestions,
    createExam,
    createUser,
    DomainFixture,
    incorrectOptionIds,
} from '../../test-utils/fixtures';
import { QuizAttemptResultBuilder } from './quiz-attempt-result.builder';

describe('QuizAttemptResultBuilder', () => {
    let dataSource: DataSource;
    let builder: QuizAttemptResultBuilder;
    let development: DomainFixture;
    let security: DomainFixture;

    const answer = async (attempt: QuizAttemptEntity, question: QuestionEntity, optionIds: string[]): Promise<void> => {
        await createAnswer(dataSource, attempt.id, question, optionIds);
    };

    const complete = async (attempt: QuizAttemptEntity): Promise<QuizAttemptEntity> => {
        await dataSource.getRepository(QuizAttemptEntity).update(
            { id: attempt.id },
            { status: 'completed', finishReason: 'manual', finishedAt: new Date('2026-11-11T10:05:00.000Z') },
        );
        return dataSource.getRepository(QuizAttemptEntity).findOneByOrFail({ id: attempt.id });
    };

    beforeEach(async () => {
        dataSource = await createTestDataSource();
        builder = new QuizAttemptResultBuilder(
            dataSource.getRepository(QuizAttemptQuestionEntity),
            dataSource.getRepository(QuestionEntity),
            dataSource.getRepository(QuestionOptionEntity),
            dataSource.getRepository(QuizAttemptAnswerEntity),
            dataSource.getRepository(QuizAttemptAnswerOptionEntity),
        );
        const exam = await createExam(dataSource);
        // Created out of order to prove the breakdown sorts by sortOrder, not insertion.
        security = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'security', weightPercent: 26, sortOrder: 1, singleQuestions: 2,
        });
        development = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development', weightPercent: 32, sortOrder: 0, singleQuestions: 1, multiQuestions: 1,
        });
    });

    afterEach(async () => {
        await dataSource.destroy();
    });

    it('scores unanswered questions as incorrect and lists them in the review', async () => {
        const user = await createUser(dataSource);
        const [securityA, securityB] = security.questions;
        const [developmentSingle, developmentMulti] = development.questions;
        const attempt = await createAttempt(dataSource, {
            userId: user.id,
            questions: [securityA, developmentSingle, securityB, developmentMulti],
            startedAt: new Date('2026-11-11T10:00:00.000Z'),
        });
        await answer(attempt, securityA, correctOptionIds(securityA));
        await answer(attempt, developmentSingle, incorrectOptionIds(developmentSingle, 1));
        await answer(attempt, developmentMulti, correctOptionIds(developmentMulti));

        const result = await builder.build(await complete(attempt));

        expect(result.attempt).toMatchObject({
            id: attempt.id,
            status: 'completed',
            finishReason: 'manual',
            totalQuestions: 4,
            finishedAt: '2026-11-11T10:05:00.000Z',
        });
        expect(result.summary).toMatchObject({ correctCount: 2, answeredCount: 3, scorePercent: 50 });

        expect(result.review.map((entry) => entry.questionId)).toEqual(
            [securityA.id, developmentSingle.id, securityB.id, developmentMulti.id],
        );
        const unanswered = result.review[2];
        expect(unanswered).toMatchObject({
            questionId: securityB.id,
            domainId: security.domain.id,
            isAnswered: false,
            isCorrect: false,
            selectedOptionIds: [],
            correctOptionIds: correctOptionIds(securityB),
            explanation: securityB.explanation,
        });
        expect(result.review[1]).toMatchObject({ isAnswered: true, isCorrect: false });
    });

    it('breaks results down by domain in sortOrder, counting unanswered as incorrect', async () => {
        const user = await createUser(dataSource);
        const [securityA, securityB] = security.questions;
        const [developmentSingle, developmentMulti] = development.questions;
        const attempt = await createAttempt(dataSource, {
            userId: user.id,
            questions: [securityA, securityB, developmentSingle, developmentMulti],
        });
        await answer(attempt, securityA, correctOptionIds(securityA));
        await answer(attempt, developmentSingle, correctOptionIds(developmentSingle));
        await answer(attempt, developmentMulti, correctOptionIds(developmentMulti));

        const result = await builder.build(await complete(attempt));

        expect(result.summary.domainBreakdown).toEqual([
            {
                domainId: development.domain.id,
                domainTitle: development.domain.title,
                totalQuestions: 2,
                correctCount: 2,
                accuracyPercent: 100,
            },
            {
                domainId: security.domain.id,
                domainTitle: security.domain.title,
                totalQuestions: 2,
                correctCount: 1,
                accuracyPercent: 50,
            },
        ]);
    });
});
