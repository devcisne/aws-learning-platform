import type { JSX } from 'react';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { topicChoices } from '@/server/quiz/topic-choices';
import { resolveStartPreset } from './preset';
import { QuizStartClient } from './quiz-start-client';

type QuizStartPageProps = {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps): Promise<JSX.Element> => {
    await requireUser();
    const topics = topicChoices(getCatalog());
    const preset = resolveStartPreset(await searchParams, topics);

    return <QuizStartClient topics={topics} preset={preset} />;
};

export default QuizStartPage;
