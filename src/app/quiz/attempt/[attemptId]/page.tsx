import type { JSX } from 'react';
import { requireUser } from '@/server/auth/request-session';
import { QuizAttemptClient } from './quiz-attempt-client';

type QuizAttemptPageProps = {
    params: Promise<{ attemptId: string }>;
};

const QuizAttemptPage = async ({ params }: QuizAttemptPageProps): Promise<JSX.Element> => {
    await requireUser();
    const { attemptId } = await params;

    return <QuizAttemptClient attemptId={attemptId} />;
};

export default QuizAttemptPage;
