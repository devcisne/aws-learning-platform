import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react';
import { LOGIN_PATH } from '@/lib/paths';
import { UNEXPECTED_ERROR_MESSAGE } from '@/lib/use-action-form';
import type { ActionResult } from '@/server/action-result';
import type { AttemptQuestionDto, InProgressAttemptDto } from '@/server/quiz/dto';
import { finishQuiz, submitAnswer } from '../../actions';
import {
    finishCounts,
    isSameSelection,
    questionStates,
    type FinishCounts,
    type QuestionState,
} from './question-states';
import { useExamCountdown } from './use-exam-countdown';

// A multiple-choice question has at least two correct options, so one selected option is never an answer.
const MIN_MULTI_SELECTION = 2;
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 60_000;

// How long to wait before the next try to end an exam whose time is up: at once the first time, then 2 s, 4 s, 8 s
// and so on up to a minute, so a server that is down is not hammered.
export const finishRetryDelayMs = (tries: number): number =>
    tries === 0 ? 0 : Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (tries - 1));

type PendingAction = 'answer' | 'finish';

type UseQuizAttemptSessionResult = {
    isExam: boolean;
    currentIndex: number;
    totalQuestions: number;
    answeredCount: number;
    current: AttemptQuestionDto;
    selectedOptionIds: string[];
    // For each question in the order of the attempt: whether the server holds an answer and whether the selection on
    // screen differs from it. The exam panel and the confirmation to finish are drawn from these.
    states: QuestionState[];
    // How many questions have no stored answer and how many have a selection that is not stored.
    counts: FinishCounts;
    // Whether the person has moved between questions, which is when focus should follow.
    hasNavigated: boolean;
    // Whether the current question was answered just now, which is when focus goes to its feedback.
    justAnswered: boolean;
    isLocked: boolean;
    canSubmit: boolean;
    // An action is under way, until the refreshed attempt has arrived.
    isPending: boolean;
    isSubmitting: boolean;
    isFinishing: boolean;
    error: string | null;
    remainingSeconds: number | null;
    goTo: (index: number) => void;
    select: (optionId: string, checked: boolean) => void;
    submit: () => void;
    finish: () => void;
};

// The state of one screen of an attempt being answered. What is stored comes in as `attempt` and is never copied:
// after an action, `router.refresh()` brings a new `attempt`, so feedback and progress always come from the server,
// and the page swaps this screen for the summary once the attempt has ended. Only what the server cannot know is kept
// here: which question is open, selections not yet saved, and the countdown.
// Expects an attempt that has at least one question, which starting one guarantees.
export const useQuizAttemptSession = (attempt: InProgressAttemptDto): UseQuizAttemptSessionResult => {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();
    const inFlight = useRef(false);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [hasNavigated, setHasNavigated] = useState(false);
    const [unsaved, setUnsaved] = useState<Record<string, string[]>>({});
    const [answeredKey, setAnsweredKey] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [autoFinishTries, setAutoFinishTries] = useState(0);
    const [pendingAction, setPendingAction] = useState<PendingAction>('answer');

    const isExam = attempt.mode === 'exam';
    const current = attempt.questions[currentIndex] ?? attempt.questions[0];
    if (!current) {
        throw new Error('An attempt always has questions.');
    }
    const key = current.question.key;
    const stored = current.answer;
    // An answered topic or mixed question is final, so what is stored is shown, whatever was clicked while it was
    // being sent or in another tab. An exam keeps its unsaved selection until it is saved.
    const isLocked = !isExam && stored !== null;
    const selectedOptionIds = (isLocked ? undefined : unsaved[key]) ?? stored?.selectedOptionIds ?? [];

    const { remainingSeconds } = useExamCountdown({
        expiresAt: isExam ? attempt.expiresAt : null,
        serverTime: attempt.serverTime,
    });

    // Back and forward navigation can bring this screen back with the attempt as it was when the page was last
    // rendered: the countdown would be off by the time spent away and answers might be outdated. So the screen asks
    // the server for a fresh attempt when it appears, once. It is not part of `run`: nothing is disabled meanwhile,
    // and the state kept here (open question, unsaved selections) survives the new props.
    const hasAskedForFresh = useRef(false);
    useEffect(() => {
        if (hasAskedForFresh.current) return;
        hasAskedForFresh.current = true;
        router.refresh();
    }, [router]);

    // Runs one action. A second call while one is under way is ignored; `isPending` also keeps the buttons disabled
    // until the refreshed attempt has arrived.
    const run = (
        action: PendingAction,
        call: () => Promise<ActionResult<unknown>>,
        { onSuccess }: { onSuccess?: () => void },
    ): void => {
        if (inFlight.current) return;
        inFlight.current = true;
        setPendingAction(action);
        setError(null);
        startTransition(async () => {
            try {
                const result = await call();
                if (result.ok) {
                    onSuccess?.();
                    router.refresh();
                } else if (result.code === 'signed_out') {
                    router.replace(LOGIN_PATH);
                } else if (result.code === 'conflict') {
                    // The attempt moved on elsewhere or the time ran out: what is stored is the truth, not an error.
                    router.refresh();
                } else {
                    setError(result.message);
                }
            } catch {
                // The details of an unexpected error are for the server log. Selections are kept for another try.
                setError(UNEXPECTED_ERROR_MESSAGE);
            } finally {
                inFlight.current = false;
            }
        });
    };

    const minimum = current.question.questionType === 'multi' ? MIN_MULTI_SELECTION : 1;
    const isChanged = stored === null || !isSameSelection(stored.selectedOptionIds, selectedOptionIds);
    const canSubmit = !isPending && !isLocked && selectedOptionIds.length >= minimum && isChanged;

    const submit = (): void => {
        if (!canSubmit) return;
        run('answer', () => submitAnswer({ attemptId: attempt.id, questionKey: key, selectedOptionIds }), {
            onSuccess: () => setAnsweredKey(key),
        });
    };

    const endAttempt = (automatic: boolean): void => {
        run(
            'finish',
            () => finishQuiz(automatic ? { attemptId: attempt.id, automatic } : { attemptId: attempt.id }),
            {},
        );
    };

    const finish = (): void => endAttempt(false);

    // When the time is up, the exam is ended for the person. While the attempt still shows as running afterwards,
    // whether the call failed or the new attempt has not arrived, try again with growing pauses. The countdown
    // follows the device clock, so the call says it is automatic: if the clock was wrong, the server refuses, the
    // refresh that follows brings the real time, and the pauses keep this from becoming a loop.
    const finishWhenTimeIsUp = useEffectEvent(() => {
        setAutoFinishTries((tries) => tries + 1);
        endAttempt(true);
    });
    const isTimeUp = isExam && remainingSeconds === 0;
    useEffect(() => {
        if (!isTimeUp || isPending) return undefined;
        const timer = setTimeout(() => finishWhenTimeIsUp(), finishRetryDelayMs(autoFinishTries));
        return () => clearTimeout(timer);
    }, [isTimeUp, isPending, autoFinishTries]);

    // Only an exam shows or counts unsaved selections: a practice question is final once answered, and a selection on
    // one that is not answered yet is simply not an answer.
    const states = questionStates(attempt.questions, isExam ? unsaved : {});

    const goTo = (index: number): void => {
        setCurrentIndex(Math.max(0, Math.min(attempt.questions.length - 1, index)));
        setHasNavigated(true);
        setAnsweredKey(null);
        setError(null);
    };

    const select = (optionId: string, checked: boolean): void => {
        if (isLocked) return;
        setUnsaved((previous) => {
            const base = previous[key] ?? stored?.selectedOptionIds ?? [];
            if (current.question.questionType === 'single') {
                return { ...previous, [key]: checked ? [optionId] : [] };
            }
            const next = checked
                ? [...base.filter((id) => id !== optionId), optionId]
                : base.filter((id) => id !== optionId);
            return { ...previous, [key]: next };
        });
    };

    return {
        isExam,
        currentIndex,
        totalQuestions: attempt.totalQuestions,
        answeredCount: attempt.answeredCount,
        current,
        selectedOptionIds,
        states,
        counts: finishCounts(states),
        hasNavigated,
        justAnswered: answeredKey === key,
        isLocked,
        canSubmit,
        isPending,
        isSubmitting: isPending && pendingAction === 'answer',
        isFinishing: isPending && pendingAction === 'finish',
        error,
        remainingSeconds,
        goTo,
        select,
        submit,
        finish,
    };
};
