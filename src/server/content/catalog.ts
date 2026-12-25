import type { ContentFiles, LessonStructure, Question } from './schemas';

export type DeepReadonly<T> = T extends readonly (infer Item)[]
    ? readonly DeepReadonly<Item>[]
    : T extends object
      ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
      : T;

export type CatalogLesson = LessonStructure & { body: string };

export type CatalogTopic = {
    slug: string;
    title: string;
    description: string;
    domainSlug: string;
    lessons: CatalogLesson[];
};

export type CatalogDomain = {
    slug: string;
    title: string;
    description: string | null;
    weightPercent: number;
    sortOrder: number;
    topics: CatalogTopic[];
};

type CatalogData = {
    exam: { code: string; title: string; description: string };
    domains: CatalogDomain[];
    questions: Question[];
};

export type Catalog = DeepReadonly<CatalogData> & {
    topicBySlug: (slug: string) => DeepReadonly<CatalogTopic> | undefined;
    questionByKey: (key: string) => DeepReadonly<Question> | undefined;
};

// Freezes every object and array reachable from the value, so the catalog cannot be changed by accident.
const deepFreeze = <T extends object>(value: T): DeepReadonly<T> => {
    for (const child of Object.values(value)) {
        if (typeof child === 'object' && child !== null) deepFreeze(child);
    }
    // DeepReadonly only changes modifiers, not shapes, so the same object satisfies it once frozen.
    return Object.freeze(value) as DeepReadonly<T>;
};

const lessonWithBody = (topicSlug: string, lesson: LessonStructure, lessonBodies: Record<string, string>) => {
    const body = lessonBodies[`${topicSlug}/${lesson.slug}`];
    if (body === undefined) {
        throw new Error(`Lesson ${topicSlug}/${lesson.slug} has no Markdown file; validate the content first`);
    }
    return { ...lesson, body };
};

// Builds the catalog from content that passed validation. It copies what it is given, so later edits to
// the input cannot reach it. Domain title, weight and order come from the blueprint only.
export const buildCatalog = (content: ContentFiles): Catalog => {
    const { blueprint, structure, questions, lessonBodies } = structuredClone(content);
    const structureByDomain = new Map(structure.domains.map((domain) => [domain.slug, domain]));

    const domains = blueprint.domains
        .toSorted((left, right) => left.sortOrder - right.sortOrder)
        .map(
            (domain): CatalogDomain => ({
                slug: domain.slug,
                title: domain.title,
                description: structureByDomain.get(domain.slug)?.description ?? null,
                weightPercent: domain.weightPercent,
                sortOrder: domain.sortOrder,
                topics: (structureByDomain.get(domain.slug)?.topics ?? []).map(
                    (topic): CatalogTopic => ({
                        slug: topic.slug,
                        title: topic.title,
                        description: topic.description,
                        domainSlug: domain.slug,
                        lessons: topic.lessons.map((lesson) => lessonWithBody(topic.slug, lesson, lessonBodies)),
                    }),
                ),
            }),
        );

    const data = deepFreeze<CatalogData>({
        exam: { code: blueprint.examCode, title: structure.title, description: structure.description },
        domains,
        questions,
    });
    const topics = new Map(data.domains.flatMap((domain) => domain.topics).map((topic) => [topic.slug, topic]));
    const questionsByKey = new Map(data.questions.map((question) => [question.key, question]));

    return Object.freeze({
        ...data,
        topicBySlug: (slug) => topics.get(slug),
        questionByKey: (key) => questionsByKey.get(key),
    });
};
