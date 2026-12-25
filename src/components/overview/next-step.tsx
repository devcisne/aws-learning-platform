import Link from 'next/link';
import { use, type JSX } from 'react';
import { AlertBox } from '@/components/alert-box';
import { EXAM_QUIZ_PATH, QUIZ_START_PATH } from '@/lib/paths';
import type { Recommendations } from '@/server/progress/types';
import type { Loaded } from './loaded';

type NextStepProps = {
    recommendations: Promise<Loaded<Recommendations>>;
};

const ExamLink = (): JSX.Element => (
    <Link href={EXAM_QUIZ_PATH} className="btn-secondary">
        Take a timed exam
    </Link>
);

// The one thing to do next, then the topics after it as plain rows. No scores or confidence: the order is the advice.
// Reads the promise with `use`, so the page's `Suspense` shows its fallback until the recommendations are ready.
export const NextStep = ({ recommendations }: NextStepProps): JSX.Element => {
    const result = use(recommendations);
    if (!result.ok) return <AlertBox>We could not load your next step.</AlertBox>;

    const [first, ...others] = result.data.recommendations;
    if (!first) {
        return (
            <>
                <h2 className="page-title">Start with a short quiz</h2>
                <p className="page-subtitle">Finish a few quizzes and your next step shows up here.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                    <Link href={QUIZ_START_PATH} className="btn-primary">
                        Start a quiz
                    </Link>
                    <ExamLink />
                </div>
            </>
        );
    }

    return (
        <>
            <h2 className="page-title">Next: {first.topicTitle}</h2>
            <p className="page-subtitle">{first.rationale}</p>
            <div className="mt-8 flex flex-wrap gap-3">
                <Link href={first.actions.retryQuizHref} className="btn-primary">
                    Start the quiz
                </Link>
                <ExamLink />
            </div>

            {others.length > 0 && (
                <>
                    <h3 className="mt-12 text-xl font-medium">After that</h3>
                    <ul className="mt-4">
                        {others.slice(0, 4).map((recommendation) => (
                            <li
                                key={recommendation.topicSlug}
                                className="flex items-baseline justify-between gap-4 border-t border-line py-4"
                            >
                                <div>
                                    <Link href={recommendation.actions.reviewTopicHref} className="link text-lg">
                                        {recommendation.topicTitle}
                                    </Link>
                                    <p className="text-muted">{recommendation.domainTitle}</p>
                                </div>
                                <Link href={recommendation.actions.retryQuizHref} className="link shrink-0">
                                    Quiz <span className="sr-only">on {recommendation.topicTitle}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </>
    );
};
