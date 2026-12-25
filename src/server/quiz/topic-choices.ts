import type { Catalog } from '../content/catalog';
import type { TopicChoiceDto } from './dto';

// Every topic of the catalog, in blueprint order, for the start form.
export const topicChoices = (catalog: Catalog): TopicChoiceDto[] => {
    const topicsWithQuestions = new Set(catalog.questions.map((question) => question.topicSlug));
    return catalog.domains.flatMap((domain) =>
        domain.topics.map((topic) => ({
            slug: topic.slug,
            title: topic.title,
            domainTitle: domain.title,
            hasQuestions: topicsWithQuestions.has(topic.slug),
        })),
    );
};
