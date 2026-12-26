import type { Metadata } from 'next';
import type { JSX } from 'react';
import { NotFoundPage } from '@/components/not-found-page';

export const metadata: Metadata = { title: 'Lesson not found' };

const LessonNotFound = (): JSX.Element => (
    <NotFoundPage title="Lesson not found" message="The requested lesson does not exist for this exam." />
);

export default LessonNotFound;
