import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuizAttemptAnswerEntity } from '../entities';
import { createTestDataSource } from '../test-utils/create-test-data-source';
import {
    createAnswer,
    createAttempt,
    createDomainWithQuestions,
    createExam,
    createUser,
    incorrectOptionIds,
} from '../test-utils/fixtures';
import { createExpiryService } from '../test-utils/services';
import { RecommendationsService } from './recommendations.service';

describe('RecommendationsService', () => {
    let dataSource: DataSource;
    let service: RecommendationsService;

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-11T10:00:00.000Z'));
        dataSource = await createTestDataSource();
        service = new RecommendationsService(
            dataSource.getRepository(QuizAttemptAnswerEntity),
            createExpiryService(dataSource),
        );
    });

    afterEach(async () => {
        vi.useRealTimers();
        await dataSource.destroy();
    });

    it('includes answers from an abandoned exam once its deadline has passed', async () => {
        const user = await createUser(dataSource);
        const exam = await createExam(dataSource);
        const { topic, questions } = await createDomainWithQuestions(dataSource, exam.id, {
            slug: 'development', weightPercent: 32, sortOrder: 0, singleQuestions: 3,
        });
        const attempt = await createAttempt(dataSource, { userId: user.id, questions });
        for (const question of questions) {
            await createAnswer(dataSource, attempt.id, question, incorrectOptionIds(question, 1));
        }

        expect((await service.getMeRecommendations(user.id)).recommendations).toHaveLength(0);

        vi.setSystemTime(new Date('2026-11-11T12:00:00.000Z'));
        const response = await service.getMeRecommendations(user.id);

        expect(response.recommendations).toHaveLength(1);
        expect(response.recommendations[0]).toMatchObject({
            topicId: topic.id,
            stats: { answeredCount: 3, correctCount: 0, accuracyPercent: 0 },
        });
    });
});
