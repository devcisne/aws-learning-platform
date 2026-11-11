import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    DomainEntity,
    ExamEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    TopicEntity,
    UserEntity,
} from '../../entities';
import { QuizModeInput } from '../dto/start-quiz-attempt.dto';
import { createTestDataSource } from '../../test-utils/create-test-data-source';
import { createDomainWithQuestions, createExam, createUser, DomainFixture } from '../../test-utils/fixtures';
import { StartQuizAttemptService } from './start-quiz-attempt.service';

const NOW = new Date('2026-11-11T10:00:00.000Z');

describe('StartQuizAttemptService', () => {
    let dataSource: DataSource;
    let service: StartQuizAttemptService;
    let user: UserEntity;
    let exam: ExamEntity;

    const createService = (): StartQuizAttemptService =>
        new StartQuizAttemptService(
            dataSource.getRepository(QuizAttemptEntity),
            dataSource.getRepository(TopicEntity),
            dataSource.getRepository(QuestionEntity),
            dataSource.getRepository(QuestionOptionEntity),
            dataSource.getRepository(QuizAttemptQuestionEntity),
            dataSource.getRepository(DomainEntity),
        );

    const createDvaDomains = async (questionsPerDomain: number[]): Promise<DomainFixture[]> => {
        const weights = [32, 26, 24, 18];
        const fixtures: DomainFixture[] = [];
        for (const [index, weightPercent] of weights.entries()) {
            fixtures.push(await createDomainWithQuestions(dataSource, exam.id, {
                slug: `domain-${index}`,
                weightPercent,
                sortOrder: index,
                singleQuestions: questionsPerDomain[index],
            }));
        }
        return fixtures;
    };

    const countByDomain = (questionTopicIds: string[], fixtures: DomainFixture[]): number[] =>
        fixtures.map(({ topic }) => questionTopicIds.filter((topicId) => topicId === topic.id).length);

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        dataSource = await createTestDataSource();
        service = createService();
        user = await createUser(dataSource);
        exam = await createExam(dataSource);
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    describe('default question count', () => {
        it('selects up to 10 questions for mixed mode', async () => {
            await createDvaDomains([20, 0, 0, 0]);

            const response = await service.execute(user.id, { mode: QuizModeInput.MIXED });

            expect(response.questions).toHaveLength(10);
        });

        it('selects up to 10 questions for topic mode', async () => {
            const [development] = await createDvaDomains([20, 0, 0, 0]);

            const response = await service.execute(user.id, { mode: QuizModeInput.TOPIC, topicId: development.topic.id });

            expect(response.questions).toHaveLength(10);
        });

        it('selects up to 65 questions for exam mode', async () => {
            await createDvaDomains([30, 30, 30, 30]);

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM });

            expect(response.questions).toHaveLength(65);
        });
    });

    describe('exam selection', () => {
        it('picks questions per domain in proportion to weight', async () => {
            const fixtures = await createDvaDomains([10, 10, 10, 10]);

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM, limit: 10 });

            expect(countByDomain(response.questions.map((question) => question.topicId), fixtures)).toEqual([3, 3, 2, 2]);
        });

        it('tops up a domain that runs short from the other domains', async () => {
            const fixtures = await createDvaDomains([1, 10, 10, 10]);

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM, limit: 10 });
            const perDomain = countByDomain(response.questions.map((question) => question.topicId), fixtures);

            expect(response.questions).toHaveLength(10);
            expect(perDomain[0]).toBe(1);
            expect(new Set(response.questions.map((question) => question.id)).size).toBe(10);
        });

        it('uses every question when the bank is smaller than the limit', async () => {
            await createDvaDomains([2, 1, 1, 1]);

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM });

            expect(response.questions).toHaveLength(5);
            expect(response.attempt.totalQuestions).toBe(5);
        });

        it('ignores inactive questions', async () => {
            const [development] = await createDvaDomains([3, 0, 0, 0]);
            await dataSource.getRepository(QuestionEntity).update({ id: development.questions[0].id }, { isActive: false });

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM });

            expect(response.questions.map((question) => question.id)).not.toContain(development.questions[0].id);
            expect(response.questions).toHaveLength(2);
        });
    });

    describe('timing', () => {
        it('sets a 120-seconds-per-question limit and deadline for exam mode', async () => {
            await createDvaDomains([2, 1, 1, 1]);

            const response = await service.execute(user.id, { mode: QuizModeInput.EXAM });

            expect(response.attempt.timeLimitSeconds).toBe(600);
            expect(response.attempt.expiresAt).toBe('2026-11-11T10:10:00.000Z');
            expect(response.serverTime).toBe(NOW.toISOString());

            const stored = await dataSource.getRepository(QuizAttemptEntity).findOneByOrFail({ id: response.attempt.id });
            expect(stored.expiresAt?.toISOString()).toBe('2026-11-11T10:10:00.000Z');
            expect(stored.timeLimitSeconds).toBe(600);
        });

        it('leaves timing empty for non-exam modes', async () => {
            const [development] = await createDvaDomains([3, 0, 0, 0]);

            const topicResponse = await service.execute(user.id, { mode: QuizModeInput.TOPIC, topicId: development.topic.id });
            const mixedResponse = await service.execute(user.id, { mode: QuizModeInput.MIXED });

            for (const response of [topicResponse, mixedResponse]) {
                expect(response.attempt.timeLimitSeconds).toBeNull();
                expect(response.attempt.expiresAt).toBeNull();
                expect(response.serverTime).toBe(NOW.toISOString());
            }
        });
    });

    it('still rejects a scope with no active questions', async () => {
        await expect(service.execute(user.id, { mode: QuizModeInput.EXAM })).rejects.toBeInstanceOf(BadRequestException);
        expect(await dataSource.getRepository(QuizAttemptEntity).count()).toBe(0);
    });
});
