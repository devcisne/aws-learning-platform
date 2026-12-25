import { z } from 'zod';
import { QUIZ_MODES, type QuizMode } from '@/server/quiz/attempt-values';
import type { TopicChoiceDto } from '@/server/quiz/dto';

export type StartPreset = {
    mode: QuizMode;
    // The topic to select whenever the topic mode is chosen: the one asked for in the address if it can be
    // chosen, else the first topic that can.
    topicSlug: string | undefined;
};

// What the address asks for, part by part. A part that is missing, repeated or not understood falls back to the
// default instead of failing the page: a link from somewhere else should never end in an error.
const presetQuerySchema = z.object({
    mode: z.enum(QUIZ_MODES).catch('topic'),
    topic: z.string().optional().catch(undefined),
});

export const resolveStartPreset = (
    searchParams: Record<string, string | string[] | undefined>,
    topics: readonly TopicChoiceDto[],
): StartPreset => {
    const { mode, topic } = presetQuerySchema.parse(searchParams);
    const choosable = topics.filter((candidate) => candidate.hasQuestions);
    const asked = choosable.find((candidate) => candidate.slug === topic);
    return { mode, topicSlug: (asked ?? choosable[0])?.slug };
};
