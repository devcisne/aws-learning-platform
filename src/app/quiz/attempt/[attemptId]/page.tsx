import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { toActionResult } from '@/server/action-result';
import { requireUser } from '@/server/auth/request-session';
import { quizDeps } from '@/server/quiz/quiz-deps';
import { readAttempt } from '@/server/quiz/read';
import { AttemptView } from './attempt-view';
import { QuizAttemptClient } from './quiz-attempt-client';
import { QuizSummary } from './quiz-summary';

// Whether the attempt exists, and whose it is, is known only after the session is checked, so the title is the same
// for all of them.
export const metadata: Metadata = { title: 'Quiz attempt' };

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
    const attempt = result.data;

    // An attempt that has ended shows its summary, never a question, and only the questions need the browser.
    return (
        <AppShell user={user}>
            <AttemptView running={attempt.status === 'in_progress'}>
                {attempt.status === 'completed' ? (
                    <QuizSummary attempt={attempt} />
                ) : (
                    <QuizAttemptClient attempt={attempt} />
                )}
            </AttemptView>
        </AppShell>
    );
};

export default QuizAttemptPage;
