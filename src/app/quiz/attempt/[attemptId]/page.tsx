import { QuizAttemptClient } from './quiz-attempt-client';

type QuizAttemptPageProps = {
    params: Promise<{ attemptId: string }>;
};

const QuizAttemptPage = async ({ params }: QuizAttemptPageProps) => {
    const { attemptId } = await params;

    return <QuizAttemptClient attemptId={attemptId} />;
};

export default QuizAttemptPage;
