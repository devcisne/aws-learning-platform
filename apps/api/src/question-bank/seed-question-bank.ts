import { DataSource, EntityManager, IsNull } from 'typeorm';
import { QuestionEntity, QuestionOptionEntity, TopicEntity } from '../entities';
import { describeStaleCitations, findStaleQuestions } from './freshness';
import { QuestionBankContent, QuestionSeed } from './types';

export type SeedQuestionBankSummary = {
    inserted: number;
    updated: number;
    retired: number;
    flagged: number;
};

type QuestionFields = Pick<
    QuestionEntity,
    'seedKey' | 'topicId' | 'questionType' | 'prompt' | 'explanation' | 'difficulty' | 'tags'
    | 'taskStatement' | 'sourceRefs' | 'needsReview' | 'reviewReason' | 'isActive'
>;

const sameValue = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

const changedFields = <T extends object>(row: T, fields: Partial<T>): Partial<T> =>
    Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => !sameValue(row[key as keyof T], value)),
    ) as Partial<T>;

const toFields = (seed: QuestionSeed, topicId: string, reviewReason: string | null): QuestionFields => ({
    seedKey: seed.key,
    topicId,
    questionType: seed.questionType,
    prompt: seed.prompt,
    explanation: seed.explanation,
    difficulty: seed.difficulty,
    tags: seed.tags,
    taskStatement: seed.taskStatement,
    sourceRefs: seed.sources,
    needsReview: reviewReason !== null,
    reviewReason,
    isActive: true,
});

// Upserts the bank by stable key inside one transaction, so a refused change leaves the DB as it was.
// Rows are updated in place (never replaced) because attempt answers reference question and option ids.
export const seedQuestionBank = async (
    dataSource: DataSource,
    content: QuestionBankContent,
): Promise<SeedQuestionBankSummary> =>
    dataSource.transaction(async (manager: EntityManager) => {
        const questionRepo = manager.getRepository(QuestionEntity);
        const optionRepo = manager.getRepository(QuestionOptionEntity);
        const summary: SeedQuestionBankSummary = { inserted: 0, updated: 0, retired: 0, flagged: 0 };

        const topics = await manager.getRepository(TopicEntity).find();
        const topicIdBySlug = new Map(topics.map((topic) => [topic.slug, topic.id]));

        const staleByKey = new Map<string, ReturnType<typeof findStaleQuestions>>();
        for (const citation of findStaleQuestions(content.questions, content.lock)) {
            staleByKey.set(citation.key, [...(staleByKey.get(citation.key) ?? []), citation]);
        }

        const seededIds = new Set<string>();

        for (const seed of content.questions) {
            const topicId = topicIdBySlug.get(seed.topicSlug);
            if (!topicId) {
                throw new Error(`[seed] Topic "${seed.topicSlug}" for question "${seed.key}" does not exist`);
            }

            const stale = staleByKey.get(seed.key);
            const fields = toFields(seed, topicId, stale ? `Source changed: ${describeStaleCitations(stale)}` : null);
            if (stale) summary.flagged += 1;

            const existing = await questionRepo.findOne({ where: { seedKey: seed.key } })
                ?? await questionRepo.findOne({ where: { topicId, prompt: seed.prompt, seedKey: IsNull() } });

            if (!existing) {
                const created = await questionRepo.save(questionRepo.create(fields));
                await optionRepo.save(seed.options.map((option, index) =>
                    optionRepo.create({ questionId: created.id, content: option.content, isCorrect: option.isCorrect, sortOrder: index + 1 })));
                seededIds.add(created.id);
                summary.inserted += 1;
                continue;
            }

            seededIds.add(existing.id);
            const options = await optionRepo.find({ where: { questionId: existing.id }, order: { sortOrder: 'ASC' } });
            if (options.length !== seed.options.length) {
                throw new Error(
                    `[seed] Option count changed for "${seed.key}" (${options.length} -> ${seed.options.length}); use a new key`,
                );
            }

            let changed = false;
            const questionChanges = changedFields(existing, fields);
            if (Object.keys(questionChanges).length > 0) {
                await questionRepo.update({ id: existing.id }, questionChanges);
                changed = true;
            }

            for (const [index, option] of options.entries()) {
                const optionChanges = changedFields(option, seed.options[index]);
                if (Object.keys(optionChanges).length > 0) {
                    await optionRepo.update({ id: option.id }, optionChanges);
                    changed = true;
                }
            }

            if (changed) summary.updated += 1;
        }

        const active = await questionRepo.find({ where: { isActive: true } });
        const retiredIds = active.filter((question) => !seededIds.has(question.id)).map((question) => question.id);
        for (const id of retiredIds) {
            await questionRepo.update({ id }, { isActive: false });
        }
        summary.retired = retiredIds.length;

        return summary;
    });
