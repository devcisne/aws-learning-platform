import type { Metadata } from 'next';
import type { JSX } from 'react';
import { NotFoundPage } from '@/components/not-found-page';

export const metadata: Metadata = { title: 'Quiz attempt not found' };

const QuizAttemptNotFound = (): JSX.Element => (
    <NotFoundPage
        title="Quiz attempt not found"
        message="There is no quiz attempt at this address, or it is not yours."
    />
);

export default QuizAttemptNotFound;
