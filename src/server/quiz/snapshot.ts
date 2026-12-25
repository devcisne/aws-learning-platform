import type { QuestionSnapshot } from '../db/schema';
import type { ScopedQuestion } from './selection';
import { shuffle } from './shuffle';

// The copy of a question that an attempt keeps. The options are shuffled here, once, and stay in this order for
// the life of the attempt. Everything is copied, so nothing in the attempt refers to the catalog.
export const buildSnapshot = ({ question, topic, domain }: ScopedQuestion, random: () => number): QuestionSnapshot => ({
    key: question.key,
    prompt: question.prompt,
    questionType: question.questionType,
    difficulty: question.difficulty,
    tags: [...question.tags],
    explanation: question.explanation,
    options: shuffle(question.options, random).map(({ id, content, isCorrect }) => ({ id, content, isCorrect })),
    topic: { ...topic },
    domain: { ...domain },
});
