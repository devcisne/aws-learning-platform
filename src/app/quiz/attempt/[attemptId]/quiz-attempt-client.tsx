'use client';

import { useState, type JSX } from 'react';
import { ShareBar } from '@/components/share-bar';
import { ExamCountdown } from './exam-countdown';
import { ExamPanel } from './exam-panel';
import { ExamShell } from './exam-shell';
import { FinishDialog } from './finish-dialog';
import { FocusShell } from './focus-shell';
import { modeLabel } from './mode-label';
import { ExamActions, PracticeActions } from './question-actions';
import type { FinishCounts } from './question-states';
import { QuizQuestionCard } from './quiz-question-card';
import { useQuizAttemptSession } from './use-quiz-attempt-session';
import type { InProgressAttemptDto } from '@/server/quiz/dto';

type QuizAttemptClientProps = {
    attempt: InProgressAttemptDto;
    appName: string;
};

const questionCount = (count: number): string => (count === 1 ? '1 question' : `${count} questions`);

// Only an exam has unsaved selections to lose.
const FinishNotes = ({ counts, isExam }: { counts: FinishCounts; isExam: boolean }): JSX.Element => (
    <>
        <p>
            {counts.unanswered === 0
                ? 'Every question has an answer.'
                : counts.unanswered === 1
                  ? '1 question is unanswered. It counts as incorrect.'
                  : `${counts.unanswered} questions are unanswered. They count as incorrect.`}
        </p>
        {isExam && counts.unsaved > 0 ? (
            <p>
                {questionCount(counts.unsaved)} {counts.unsaved === 1 ? 'has' : 'have'} a selection that is not saved.
                Finishing does not save it.
            </p>
        ) : null}
    </>
);

export const QuizAttemptClient = ({ attempt, appName }: QuizAttemptClientProps): JSX.Element => {
    const session = useQuizAttemptSession(attempt);
    const { isExam, currentIndex, totalQuestions, current } = session;
    const [isAsking, setIsAsking] = useState(false);
    const [focusRequest, setFocusRequest] = useState(0);

    // The automatic finish never asks. The question is forgotten, not only closed: the clock can move back when the
    // server corrects it, and the dialog must not open by itself then.
    const isTimeUp = session.remainingSeconds === 0;
    if (isTimeUp && isAsking) setIsAsking(false);

    // For when the control that had focus is gone, or does not move anything.
    const focusQuestion = (): void => setFocusRequest((count) => count + 1);

    // A practice quiz asks only when something would be left unanswered. With the time up there is nothing to ask: the
    // person is trying to end what the automatic finish could not.
    const requestFinish = (): void => {
        if (isTimeUp) session.retryAutoFinish();
        else if (isExam || session.counts.unanswered > 0) setIsAsking(true);
        else session.finish();
    };
    const keepGoing = (): void => {
        setIsAsking(false);
        focusQuestion();
    };
    const finishNow = (): void => {
        setIsAsking(false);
        session.finish();
    };

    const { error, errorQuestionIndex } = session;
    const errorText =
        error !== null && errorQuestionIndex !== null && errorQuestionIndex >= 0 && errorQuestionIndex !== currentIndex
            ? `Question ${errorQuestionIndex + 1} could not be saved. ${error}`
            : error;

    const feedback = current.answer && !current.answer.feedbackWithheld ? current.answer : null;
    const isLast = currentIndex >= totalQuestions - 1;
    const isFirst = currentIndex === 0;

    const question = (
        <>
            <QuizQuestionCard
                key={current.question.key}
                question={current.question}
                index={currentIndex}
                totalQuestions={totalQuestions}
                answer={current.answer}
                selectedOptionIds={session.selectedOptionIds}
                isLocked={session.isLocked}
                focusHeading={session.hasNavigated}
                focusRequest={focusRequest}
                focusFeedback={session.justAnswered}
                onSelect={session.select}
            />

            {/* Always present, so a screen reader announces what is put in it. */}
            <p role="status" className="sr-only">
                {isExam && session.justAnswered && current.answer ? 'Answer saved.' : ''}
            </p>
            <div role="alert">{errorText ? <p className="mt-4 text-negative">{errorText}</p> : null}</div>
        </>
    );

    const dialog = (
        <FinishDialog
            open={isAsking}
            title={isExam ? 'Finish the exam?' : 'Finish the quiz?'}
            onKeepGoing={keepGoing}
            onFinish={finishNow}
        >
            <FinishNotes counts={session.counts} isExam={isExam} />
        </FinishDialog>
    );

    if (!isExam) {
        return (
            <>
                <FocusShell
                    appName={appName}
                    modeLabel={modeLabel(attempt.mode)}
                    actionBar={
                        <PracticeActions
                            question={current.question}
                            feedback={feedback}
                            isFirst={isFirst}
                            isLast={isLast}
                            canSubmit={session.canSubmit}
                            isSubmitting={session.isSubmitting}
                            isFinishing={session.isFinishing}
                            isPending={session.isPending}
                            onPrevious={() => session.goTo(currentIndex - 1)}
                            onSkip={() => session.goTo(currentIndex + 1)}
                            onSubmit={session.submit}
                            onNext={() => session.goTo(currentIndex + 1)}
                            onFinish={requestFinish}
                        />
                    }
                >
                    <ShareBar percent={((currentIndex + 1) / totalQuestions) * 100} />
                    <div className="mt-8">{question}</div>
                </FocusShell>
                {dialog}
            </>
        );
    }

    const currentState = session.states[currentIndex];
    const saveStatus = currentState?.unsaved ? 'Not saved yet' : currentState?.stored ? 'Saved' : 'No answer yet';

    return (
        <>
            <ExamShell
                status={
                    <div
                        data-sticky-top=""
                        className="sticky top-0 z-10 border-b border-line bg-bg [@media(max-height:32rem)]:static"
                    >
                        <div className="mx-auto flex w-full max-w-[43.75rem] items-baseline justify-between gap-4 px-6 py-3">
                            <p className="flex items-baseline gap-2">
                                <span className="text-muted">Time left</span>
                                {session.remainingSeconds !== null ? (
                                    <ExamCountdown remainingSeconds={session.remainingSeconds} />
                                ) : (
                                    // Until the first tick in the browser: the same width, so nothing moves.
                                    <span aria-hidden="true" className="invisible font-serif text-2xl tabular-nums">
                                        0:00:00
                                    </span>
                                )}
                            </p>
                            <p className="tabular-nums">
                                {session.answeredCount} of {totalQuestions} answered
                            </p>
                        </div>
                    </div>
                }
                panel={(closeMenu) => (
                    <ExamPanel
                        states={session.states}
                        currentIndex={currentIndex}
                        isPending={session.isPending}
                        isFinishing={session.isFinishing}
                        onGoTo={(index) => {
                            // Choosing the open question moves nothing, so focus is moved by hand.
                            if (index === currentIndex) focusQuestion();
                            else session.goTo(index);
                            closeMenu();
                        }}
                        onFinish={() => {
                            closeMenu();
                            requestFinish();
                        }}
                    />
                )}
                actionBar={
                    <ExamActions
                        saveStatus={saveStatus}
                        isFirst={isFirst}
                        isLast={isLast}
                        canSubmit={session.canSubmit}
                        isSubmitting={session.isSubmitting}
                        onPrevious={() => session.goTo(currentIndex - 1)}
                        onNext={() => session.goTo(currentIndex + 1)}
                        onSave={session.submit}
                    />
                }
            >
                {question}
            </ExamShell>
            {dialog}
        </>
    );
};
