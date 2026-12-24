import type { Question, SourcesLock } from './schemas';

export type StaleCitation = {
    key: string;
    sourceId: string;
    anchor: string;
    reason: 'changed' | 'removed';
};

// A question is stale when a section it was written from has changed or disappeared since.
export const findStaleQuestions = (questions: readonly Question[], lock: SourcesLock): StaleCitation[] =>
    questions.flatMap((question) =>
        question.sources.flatMap((citation): StaleCitation[] => {
            const current = lock[citation.sourceId]?.sections[citation.anchor];
            if (current === citation.sha256) return [];
            return [
                {
                    key: question.key,
                    sourceId: citation.sourceId,
                    anchor: citation.anchor,
                    reason: current ? 'changed' : 'removed',
                },
            ];
        }),
    );
