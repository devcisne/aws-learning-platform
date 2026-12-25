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
    // The name in the header of a practice quiz, from the page, which knows the exam.
    appName: string;
};

const questionCount = (count: number): string => (count === 1 ? '1 question' : `${count} questions`);

// What finishing now would leave behind, in words. A question left unanswered counts as incorrect, in a quiz and in an
// exam. An exam also says how many selections would be lost; a practice quiz has no unsaved selections.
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

// The screen of an attempt being answered: the shell for its mode, the question, the actions and the confirmation to
// end it. Everything that is stored goes through `useQuizAttemptSession`; this only decides what to show and when to
// ask before finishing.
export const QuizAttemptClient = ({ attempt, appName }: QuizAttemptClientProps): JSX.Element => {
    const session = useQuizAttemptSession(attempt);
    const { isExam, currentIndex, totalQuestions, current } = session;
    const [isAsking, setIsAsking] = useState(false);

    // The automatic finish never asks. It closes the question if it is open, and the attempt ends by itself.
    const isTimeUp = session.remainingSeconds === 0;
    const isDialogOpen = isAsking && !isTimeUp;

    // An exam always asks. A practice quiz asks only when something would be left unanswered, so finishing it after
    // answering everything is one click and finishing it half way is never an accident.
    const requestFinish = (): void => {
        if (isExam || session.counts.unanswered > 0) setIsAsking(true);
        else session.finish();
    };
    const finishNow = (): void => {
        setIsAsking(false);
        session.finish();
    };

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
                focusFeedback={session.justAnswered}
                onSelect={session.select}
            />

            {/* Always present, so a screen reader announces what is put in it. */}
            <p role="status" className="sr-only">
                {isExam && session.justAnswered && current.answer ? 'Answer saved.' : ''}
            </p>
            <div role="alert">{session.error ? <p className="mt-4 text-negative">{session.error}</p> : null}</div>
        </>
    );

    const dialog = (
        <FinishDialog
            open={isDialogOpen}
            title={isExam ? 'Finish the exam?' : 'Finish the quiz?'}
            finishLabel="Finish now"
            onKeepGoing={() => setIsAsking(false)}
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
                    <div className="sticky top-0 z-10 border-b border-line bg-bg">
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
                            session.goTo(index);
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
