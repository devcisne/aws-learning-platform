'use server';

import { redirect } from 'next/navigation';
import { toActionResult, type ActionFailure, type ActionResult } from '@/server/action-result';
import { requireUserForAction } from '@/server/auth/request-session';
import { answerQuestion } from '@/server/quiz/answer';
import type { AnswerResultDto } from '@/server/quiz/dto';
import { finishAttempt } from '@/server/quiz/finish';
import { attemptPath } from '@/lib/paths';
import { quizDeps } from '@/server/quiz/quiz-deps';
import type { AnswerInput, FinishAttemptInput, StartAttemptInput } from '@/server/quiz/schemas';
import { startAttempt } from '@/server/quiz/start';

// A Server Action is a public endpoint however it is called, so each one starts by checking the session itself, and
// the domain functions validate the input again: the types here describe what the page sends, not what arrives.
// Each takes the user's id from the session, never from the input, so nobody can act on another user's attempt.

// A failure is returned. Success never returns: the user is sent to the attempt, after `toActionResult` (see there).
export const startQuiz = async (input: StartAttemptInput): Promise<ActionFailure> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    const result = await toActionResult(() => startAttempt(quizDeps(), session.data.id, input));
    if (!result.ok) return result;
    return redirect(attemptPath(result.data.id));
};

// Returns the stored answer and the progress. What it revealed (the feedback of a topic or mixed question) is shown
// from the attempt the page reads again after it, so the screen never holds a copy of the truth.
export const submitAnswer = async (input: AnswerInput): Promise<ActionResult<AnswerResultDto>> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    return toActionResult(() => answerQuestion(quizDeps(), session.data.id, input));
};

export const finishQuiz = async (input: FinishAttemptInput): Promise<ActionResult> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    return toActionResult(async (): Promise<undefined> => {
        await finishAttempt(quizDeps(), session.data.id, input);
        return undefined;
    });
};
