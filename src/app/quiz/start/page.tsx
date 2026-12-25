import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { topicChoices } from '@/server/quiz/topic-choices';
import { resolveStartPreset } from './preset';
import { QuizStartClient } from './quiz-start-client';

type QuizStartPageProps = {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const topics = topicChoices(getCatalog());
    const preset = resolveStartPreset(await searchParams, topics);

    return <QuizStartClient topics={topics} preset={preset} authBar={<AuthActions user={user} />} />;
};

export default QuizStartPage;
