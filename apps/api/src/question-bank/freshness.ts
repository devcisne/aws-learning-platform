import { QuestionSeed, SourcesLock } from './types';

export type StaleCitation = {
    key: string;
    sourceId: string;
    anchor: string;
    reason: 'changed' | 'removed';
};

// A question is stale when a section it was written from has changed or disappeared since.
export const findStaleQuestions = (questions: QuestionSeed[], lock: SourcesLock): StaleCitation[] =>
    questions.flatMap((question) =>
        question.sources.flatMap((citation): StaleCitation[] => {
            const current = lock[citation.sourceId]?.sections[citation.anchor];
            if (current === citation.sha256) return [];
            return [{ key: question.key, sourceId: citation.sourceId, anchor: citation.anchor, reason: current ? 'changed' : 'removed' }];
        }));

export const describeStaleCitations = (stale: StaleCitation[]): string =>
    stale.map((citation) => `${citation.sourceId}#${citation.anchor} ${citation.reason}`).join('; ');
