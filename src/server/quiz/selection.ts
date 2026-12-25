import type { Catalog, DeepReadonly } from '../content/catalog';
import type { Question } from '../content/schemas';
import { allocateDomainQuotas, type WeightedDomain } from './quotas';
import type { QuizMode } from './attempt-values';
import { shuffle } from './shuffle';

// A question together with the topic and domain it belongs to, which is what an attempt copies.
export type ScopedQuestion = {
    question: DeepReadonly<Question>;
    topic: { slug: string; title: string };
    domain: { slug: string; title: string; sortOrder: number };
};

// Every question of the catalog with its topic and domain, found in one pass. A question whose topic is not in the
// structure cannot appear here; content validation refuses such content before the server starts.
export const scopeQuestions = (catalog: Catalog): ScopedQuestion[] => {
    const questionsByTopic = Map.groupBy(catalog.questions, (question) => question.topicSlug);
    return catalog.domains.flatMap((domain) =>
        domain.topics.flatMap((topic) =>
            (questionsByTopic.get(topic.slug) ?? []).map((question) => ({
                question,
                topic: { slug: topic.slug, title: topic.title },
                domain: { slug: domain.slug, title: domain.title, sortOrder: domain.sortOrder },
            })),
        ),
    );
};

export type Selection = { mode: QuizMode; topicSlug: string | undefined; limit: number };

// Each domain's share by weight, then any shortfall from the rest at random, then shuffled so domains interleave.
const selectForExam = (
    candidates: readonly ScopedQuestion[],
    domains: readonly WeightedDomain[],
    limit: number,
    random: () => number,
): ScopedQuestion[] => {
    const quotas = allocateDomainQuotas(domains, limit);
    const shares = domains.flatMap((domain) =>
        shuffle(
            candidates.filter((candidate) => candidate.domain.slug === domain.slug),
            random,
        ).slice(0, quotas.get(domain.slug)),
    );
    const taken = new Set(shares.map((share) => share.question.key));
    const topUp = shuffle(
        candidates.filter((candidate) => !taken.has(candidate.question.key)),
        random,
    ).slice(0, limit - shares.length);
    return shuffle([...shares, ...topUp], random);
};

// Up to `limit` questions in the requested scope. Fewer when the scope holds fewer, none when it holds none.
export const selectQuestions = (
    candidates: readonly ScopedQuestion[],
    domains: readonly WeightedDomain[],
    { mode, topicSlug, limit }: Selection,
    random: () => number,
): ScopedQuestion[] => {
    if (mode === 'exam') return selectForExam(candidates, domains, limit, random);
    const inScope =
        topicSlug === undefined ? candidates : candidates.filter((candidate) => candidate.topic.slug === topicSlug);
    return shuffle(inScope, random).slice(0, limit);
};
