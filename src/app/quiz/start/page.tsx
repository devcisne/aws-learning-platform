import type { JSX } from 'react';
import { QuizStartClient } from './quiz-start-client';

type QuizStartPageProps = {
    searchParams: Promise<{ topicId?: string }>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps): Promise<JSX.Element> => {
    const { topicId } = await searchParams;

    return <QuizStartClient presetTopicId={topicId} />;
};

export default QuizStartPage;
