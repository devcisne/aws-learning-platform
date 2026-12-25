import type { Metadata } from 'next';
import type { JSX } from 'react';
import { NotFoundPage } from '@/components/not-found-page';

export const metadata: Metadata = { title: 'Topic not found' };

const TopicNotFound = (): JSX.Element => (
    <NotFoundPage title="Topic not found" message="The requested topic does not exist for this exam." />
);

export default TopicNotFound;
