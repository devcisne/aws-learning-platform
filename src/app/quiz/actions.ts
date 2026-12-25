'use server';

import { redirect } from 'next/navigation';
import { toActionResult, type ActionFailure, type ActionResult } from '@/server/action-result';
import { requireUserForAction } from '@/server/auth/request-session';
import { answerQuestion } from '@/server/quiz/answer';
import type { AnswerResultDto } from '@/server/quiz/dto';
import { finishAttempt } from '@/server/quiz/finish';
import { quizDeps } from '@/server/quiz/quiz-deps';
import type { AnswerInput, AttemptRefInput, StartAttemptInput } from '@/server/quiz/schemas';
import { startAttempt } from '@/server/quiz/start';

// A Server Action is a public endpoint however it is called, so each one starts by checking the session itself, and
// the domain functions validate the input again: the types here describe what the page sends, not what arrives.
// Each takes the user's id from the session, never from the input, so nobody can act on another user's attempt.

// Not exported: a 'use server' file may export nothing but actions.
const QUIZ_ATTEMPT_PATH = '/quiz/attempt';

// A failure is returned. Success never returns: the user is sent to the attempt, and `redirect()` works by
// throwing, so it stays outside `toActionResult`, which would otherwise rethrow it as if it were a bug.
export const startQuiz = async (input: StartAttemptInput): Promise<ActionFailure> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    const result = await toActionResult(() => startAttempt(quizDeps(), session.data.id, input));
    if (!result.ok) return result;
    return redirect(`${QUIZ_ATTEMPT_PATH}/${result.data.id}`);
};

// The page shows what the answer revealed by reading the attempt again, so only the confirmation is returned.
export const submitAnswer = async (input: AnswerInput): Promise<ActionResult<AnswerResultDto>> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    return toActionResult(() => answerQuestion(quizDeps(), session.data.id, input));
};

export const finishQuiz = async (input: AttemptRefInput): Promise<ActionResult> => {
    const session = await requireUserForAction();
    if (!session.ok) return session;
    return toActionResult(async (): Promise<undefined> => {
        await finishAttempt(quizDeps(), session.data.id, input);
        return undefined;
    });
};
