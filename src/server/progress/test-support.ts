import { vi } from 'vitest';
import type { Catalog } from '../content/catalog';
import type { AppDatabase } from '../db/connection';
import { answerQuestion } from '../quiz/answer';
import type { QuizMode } from '../quiz/attempt-values';
import { finishAttempt } from '../quiz/finish';
import { startAttempt } from '../quiz/start';
import { correctIds, topicOf, wrongIds } from '../quiz/test-support';
import type { QuizDeps } from '../quiz/types';

export const DAY = 24 * 60 * 60 * 1000;

// The catalog as it is after the owner removes a domain with its topics, for history that outlives the content.
export const withoutDomain = (catalog: Catalog, domainSlug: string): Catalog => ({
    ...catalog,
    domains: catalog.domains.filter((domain) => domain.slug !== domainSlug),
    topicBySlug: (slug) =>
        catalog.topicBySlug(slug)?.domainSlug === domainSlug ? undefined : catalog.topicBySlug(slug),
});

export const withoutTopic = (catalog: Catalog, topicSlug: string): Catalog => ({
    ...catalog,
    domains: catalog.domains.map((domain) => ({
        ...domain,
        topics: domain.topics.filter((topic) => topic.slug !== topicSlug),
    })),
    topicBySlug: (slug) => (slug === topicSlug ? undefined : catalog.topicBySlug(slug)),
});

export const withDomainTitle = (catalog: Catalog, domainSlug: string, title: string): Catalog => ({
    ...catalog,
    domains: catalog.domains.map((domain) => (domain.slug === domainSlug ? { ...domain, title } : domain)),
});

// The SQL of every statement `action` runs, to show how much it reads and which columns.
export const statementsOf = async (db: AppDatabase, action: () => Promise<unknown>): Promise<string[]> => {
    const prepare = vi.spyOn(db.$client, 'prepare');
    try {
        await action();
        return prepare.mock.calls.map(([sql]) => sql);
    } finally {
        prepare.mockRestore();
    }
};

export type Play = {
    // A topic quiz by default, in the topic of the domain `domain`, because which domains a mixed quiz or an exam
    // draws from is up to chance.
    mode?: QuizMode;
    domain?: string;
    // The first questions are answered correctly, the next ones wrongly, the rest not at all.
    correct?: number;
    wrong?: number;
    // How many questions the attempt has. At least those answered.
    questions?: number;
};

// Plays an attempt through the real functions at the clock's current time, and finishes it there.
export const playAttempt = async (deps: QuizDeps, userId: string, play: Play = {}): Promise<string> => {
    const { mode = 'topic', domain = 'development', correct = 0, wrong = 0 } = play;
    const started = await startAttempt(deps, userId, {
        mode,
        topicSlug: mode === 'topic' ? topicOf(domain) : undefined,
        limit: play.questions ?? correct + wrong,
    });

    const keys = started.questions.map(({ question }) => question.key);
    for (const [index, key] of keys.slice(0, correct + wrong).entries()) {
        const question = deps.catalog.questions.find((candidate) => candidate.key === key);
        if (!question) throw new Error(`No question ${key}`);
        const selectedOptionIds =
            index < correct
                ? correctIds(deps.catalog, key)
                : // A multiple-choice question needs at least two options to be an answer at all.
                  wrongIds(deps.catalog, key, question.questionType === 'multi' ? 2 : 1);
        await answerQuestion(deps, userId, { attemptId: started.id, questionKey: key, selectedOptionIds });
    }

    await finishAttempt(deps, userId, { attemptId: started.id });
    return started.id;
};
