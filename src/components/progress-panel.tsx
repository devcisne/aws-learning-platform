import type { JSX } from 'react';
import type { ProgressFilters } from '@/server/progress/filters';
import { getProgress } from '@/server/progress/progress';
import { quizDeps } from '@/server/quiz/quiz-deps';
import { ProgressWidgets } from './progress-widgets';

type ProgressPanelProps = {
    // The page has already checked the session and passes who is signed in. The panel must not check it itself: it
    // renders after the page has started streaming, when a redirect is no longer possible.
    userId: string;
    filters: ProgressFilters;
};

// Not caught here: a failure is an unexpected one, which Next.js logs on the server and the page's `StreamedPanel`
// shows as an error in place of this panel.
export const ProgressPanel = async ({ userId, filters }: ProgressPanelProps): Promise<JSX.Element> => (
    <ProgressWidgets progress={await getProgress(quizDeps(), userId, filters)} />
);
