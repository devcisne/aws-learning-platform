import type { JSX } from 'react';
import { requireUser } from '@/server/auth/request-session';
import { QuizStartClient } from './quiz-start-client';

type QuizStartPageProps = {
    searchParams: Promise<{ topicId?: string }>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps): Promise<JSX.Element> => {
    await requireUser();
    const { topicId } = await searchParams;

    return <QuizStartClient presetTopicId={topicId} />;
};

export default QuizStartPage;
