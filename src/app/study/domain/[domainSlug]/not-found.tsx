import type { Metadata } from 'next';
import type { JSX } from 'react';
import { NotFoundPage } from '@/components/not-found-page';

export const metadata: Metadata = { title: 'Domain not found' };

const DomainNotFound = (): JSX.Element => (
    <NotFoundPage title="Domain not found" message="The requested domain does not exist for this exam." />
);

export default DomainNotFound;
