import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { studyTitle } from '@/lib/exam-code';
import { toActionResult } from '@/server/action-result';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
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

    // The page picks the shell. A running attempt is the screen with the questions, which brings its own shell: the
    // focus shell of a practice quiz or the exam panel (design §3). An attempt that has ended is its summary in the
    // shell with the sidebar. `AttemptView` wraps whichever it is, so it is still there when a running attempt turns
    // into a finished one and can move focus to the summary's heading.
    return (
        <AttemptView running={attempt.status === 'in_progress'}>
            {attempt.status === 'completed' ? (
                <AppShell user={user}>
                    <QuizSummary attempt={attempt} />
                </AppShell>
            ) : (
                <QuizAttemptClient attempt={attempt} appName={studyTitle(getCatalog().exam.code)} />
            )}
        </AttemptView>
    );
};

export default QuizAttemptPage;
