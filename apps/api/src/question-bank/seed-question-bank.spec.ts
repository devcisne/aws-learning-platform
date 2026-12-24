import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    TopicEntity,
} from '../entities';
import { createTestDataSource } from '../test-utils/create-test-data-source';
import { createAttempt, createDomainWithQuestions, createExam, createUser } from '../test-utils/fixtures';
import { seedQuestionBank } from './seed-question-bank';
import { QuestionBankContent, QuestionSeed, SourcesLock } from './types';

const LOCK: SourcesLock = {
    'lambda-runtime': {
        url: 'https://docs.aws.amazon.com/lambda/latest/dg/runtime.md',
        fetchedAt: '2026-11-12T00:00:00.000Z',
        etag: null,
        lastModified: null,
        sections: { 'cold-starts-pc': 'hash-pc' },
    },
};

const seedQuestion = (overrides: Partial<QuestionSeed> = {}): QuestionSeed => ({
    key: 'lambda-provisioned-concurrency',
    topicSlug: 'lambda-topic',
    taskStatement: '1.2',
    questionType: 'single',
    difficulty: 'medium',
    prompt: 'Which setting keeps execution environments initialized?',
    explanation: 'Provisioned concurrency pre-initializes environments.',
    tags: ['lambda'],
    options: [
        { content: 'Provisioned concurrency', isCorrect: true },
        { content: 'Reserved concurrency', isCorrect: false },
        { content: 'Larger memory', isCorrect: false },
        { content: 'Longer timeout', isCorrect: false },
    ],
    sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }],
    ...overrides,
});

const content = (questions: QuestionSeed[], lock: SourcesLock = LOCK): QuestionBankContent => ({
    blueprint: { examCode: 'dva-c02', guide: { url: '', version: '1.3', sha256: '', fetchedAt: '' }, domains: [] },
    sources: [{ id: 'lambda-runtime', url: LOCK['lambda-runtime'].url, title: 'Runtime' }],
    lock,
    questions,
});

describe('seedQuestionBank', () => {
    let dataSource: DataSource;
    let topic: TopicEntity;

    const questions = () => dataSource.getRepository(QuestionEntity).find({ relations: { options: true }, order: { createdAt: 'ASC' } });
    const optionsOf = (questionId: string) =>
        dataSource.getRepository(QuestionOptionEntity).find({ where: { questionId }, order: { sortOrder: 'ASC' } });

    beforeEach(async () => {
        dataSource = await createTestDataSource();
        const exam = await createExam(dataSource);
        ({ topic } = await createDomainWithQuestions(dataSource, exam.id, { slug: 'lambda', weightPercent: 32, sortOrder: 1 }));
    });

    afterEach(async () => {
        await dataSource.destroy();
    });

    it('inserts new questions with options in order and provenance', async () => {
        const summary = await seedQuestionBank(dataSource, content([seedQuestion()]));

        const [question] = await questions();
        expect(summary).toMatchObject({ inserted: 1, updated: 0, retired: 0, flagged: 0 });
        expect(question).toMatchObject({
            seedKey: 'lambda-provisioned-concurrency',
            topicId: topic.id,
            taskStatement: '1.2',
            isActive: true,
            needsReview: false,
            sourceRefs: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc' }],
        });
        expect((await optionsOf(question.id)).map((option) => [option.content, option.isCorrect])).toEqual([
            ['Provisioned concurrency', true],
            ['Reserved concurrency', false],
            ['Larger memory', false],
            ['Longer timeout', false],
        ]);
    });

    it('changes nothing when seeded twice', async () => {
        await seedQuestionBank(dataSource, content([seedQuestion()]));
        const before = await questions();

        const summary = await seedQuestionBank(dataSource, content([seedQuestion()]));

        expect(summary).toMatchObject({ inserted: 0, updated: 0, retired: 0 });
        expect(await questions()).toEqual(before);
    });

    it('updates an edited question and option in place, keeping attempt history', async () => {
        await seedQuestionBank(dataSource, content([seedQuestion()]));
        const [original] = await questions();
        const [firstOption] = await optionsOf(original.id);
        const user = await createUser(dataSource);
        const attempt = await createAttempt(dataSource, { userId: user.id, questions: [original], mode: 'mixed' });
        const answer = await dataSource.getRepository(QuizAttemptAnswerEntity).save({
            attemptId: attempt.id, questionId: original.id, isCorrect: true, scoreAwarded: 1, answeredAt: new Date(),
        });
        await dataSource.getRepository(QuizAttemptAnswerOptionEntity).save({ attemptAnswerId: answer.id, optionId: firstOption.id });

        const edited = seedQuestion({
            explanation: 'Provisioned concurrency keeps environments initialized ahead of invocations.',
            options: seedQuestion().options.map((option, index) => (index === 0 ? { ...option, content: 'Configure provisioned concurrency' } : option)),
        });
        const summary = await seedQuestionBank(dataSource, content([edited]));

        const [updated] = await questions();
        const updatedOptions = await optionsOf(updated.id);
        expect(summary).toMatchObject({ inserted: 0, updated: 1 });
        expect(updated.id).toBe(original.id);
        expect(updated.explanation).toBe(edited.explanation);
        expect(updatedOptions[0]).toMatchObject({ id: firstOption.id, content: 'Configure provisioned concurrency' });
        const history = await dataSource.getRepository(QuizAttemptAnswerOptionEntity).find({ relations: { option: true } });
        expect(history.map((entry) => entry.option.content)).toEqual(['Configure provisioned concurrency']);
    });

    it('deactivates a question removed from the seed instead of deleting it', async () => {
        await seedQuestionBank(dataSource, content([seedQuestion(), seedQuestion({ key: 'second-question', prompt: 'Second?' })]));

        const summary = await seedQuestionBank(dataSource, content([seedQuestion()]));

        const rows = await questions();
        expect(summary).toMatchObject({ retired: 1 });
        expect(rows.map((row) => [row.seedKey, row.isActive])).toEqual([
            ['lambda-provisioned-concurrency', true],
            ['second-question', false],
        ]);
    });

    it('adopts a legacy keyless question by topic and prompt instead of duplicating it', async () => {
        const legacy = await dataSource.getRepository(QuestionEntity).save({
            topicId: topic.id,
            questionType: 'single',
            prompt: seedQuestion().prompt,
            explanation: 'Old explanation.',
            difficulty: 'easy',
            tags: [],
            isActive: true,
        });
        await dataSource.getRepository(QuestionOptionEntity).save(
            seedQuestion().options.map((option, index) => ({ questionId: legacy.id, ...option, sortOrder: index + 1 })),
        );

        const summary = await seedQuestionBank(dataSource, content([seedQuestion()]));

        const rows = await questions();
        expect(summary).toMatchObject({ inserted: 0, updated: 1 });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: legacy.id, seedKey: 'lambda-provisioned-concurrency', explanation: seedQuestion().explanation });
    });

    it('refuses an option-count change under the same key and leaves the DB untouched', async () => {
        await seedQuestionBank(dataSource, content([seedQuestion()]));
        const before = await questions();
        const asMulti = seedQuestion({
            questionType: 'multi',
            explanation: 'Changed too.',
            options: [...seedQuestion().options, { content: 'Fifth option', isCorrect: true }],
        });

        await expect(seedQuestionBank(dataSource, content([asMulti, seedQuestion({ key: 'other', prompt: 'Other?' })])))
            .rejects.toThrow(/lambda-provisioned-concurrency/);
        expect(await questions()).toEqual(before);
    });

    it('flags a question whose cited section changed, keeping it active, and clears the flag once re-cited', async () => {
        await seedQuestionBank(dataSource, content([seedQuestion()]));
        const changedLock: SourcesLock = {
            'lambda-runtime': { ...LOCK['lambda-runtime'], sections: { 'cold-starts-pc': 'hash-pc-v2' } },
        };

        const flaggedSummary = await seedQuestionBank(dataSource, content([seedQuestion()], changedLock));
        const [flagged] = await questions();

        expect(flaggedSummary.flagged).toBe(1);
        expect(flagged).toMatchObject({ isActive: true, needsReview: true });
        expect(flagged.reviewReason).toContain('lambda-runtime#cold-starts-pc changed');

        const recited = seedQuestion({ sources: [{ sourceId: 'lambda-runtime', anchor: 'cold-starts-pc', sha256: 'hash-pc-v2' }] });
        await seedQuestionBank(dataSource, content([recited], changedLock));
        const [cleared] = await questions();

        expect(cleared).toMatchObject({ needsReview: false, reviewReason: null });
    });

    it('fails on a topic slug that is not in the database', async () => {
        await expect(seedQuestionBank(dataSource, content([seedQuestion({ topicSlug: 'missing-topic' })])))
            .rejects.toThrow(/missing-topic/);
    });
});
