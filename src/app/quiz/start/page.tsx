import { QuizStartClient } from './quiz-start-client';

type QuizStartPageProps = {
    searchParams: Promise<{ topicId?: string }>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps) => {
    const { topicId } = await searchParams;

    return <QuizStartClient presetTopicId={topicId} />;
};

export default QuizStartPage;
