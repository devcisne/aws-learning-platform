import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AuthActions } from '@/components/auth-actions';
import { toActionResult } from '@/server/action-result';
import { requireUser } from '@/server/auth/request-session';
import { quizDeps } from '@/server/quiz/quiz-deps';
import { readAttempt } from '@/server/quiz/read';
import { QuizAttemptClient } from './quiz-attempt-client';

type QuizAttemptPageProps = {
    params: Promise<{ attemptId: string }>;
};

const QuizAttemptPage = async ({ params }: QuizAttemptPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const { attemptId } = await params;

    const result = await toActionResult(() => readAttempt(quizDeps(), user.id, { attemptId }));
    // An attempt that is not there and one that belongs to someone else look the same on purpose.
    if (!result.ok) {
        if (result.code === 'not_found') notFound();
        throw new Error(result.message);
    }

    return <QuizAttemptClient attempt={result.data} authBar={<AuthActions user={user} />} />;
};

export default QuizAttemptPage;
