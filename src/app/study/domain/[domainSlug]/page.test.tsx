import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from '@/server/auth/register';
import { createTestAuthDeps, validRegistration } from '@/server/auth/test-support';
import type { AuthDeps } from '@/server/auth/types';
import type { Catalog } from '@/server/content/catalog';
import { catalogOf } from '@/server/quiz/test-support';
import { cookieJar, NotFoundSignal, Redirected } from '@/test/next-mocks';
import DomainNotFound from './not-found';

vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

let auth: AuthDeps = createTestAuthDeps();
let catalog: Catalog = catalogOf([0, 0, 0, 0]);
vi.mock('@/server/auth/auth-deps', () => ({ authDeps: (): AuthDeps => auth }));
vi.mock('@/server/content/current-catalog', () => ({ getCatalog: (): Catalog => catalog }));

const { default: DomainPage } = await import('./page');

const signIn = async (): Promise<void> => {
    const { session } = await register({ ...auth, allowSignup: true }, validRegistration);
    cookieJar.values.set('session', session.token);
};

const openPage = (domainSlug: string): Promise<ReactElement> => DomainPage({ params: Promise.resolve({ domainSlug }) });

beforeEach(() => {
    auth = createTestAuthDeps();
    catalog = catalogOf([0, 0, 0, 0]);
    cookieJar.reset();
});

describe('the domain page', () => {
    it('sends a visitor without a session to the login page', async () => {
        await expect(openPage('security')).rejects.toEqual(new Redirected('/auth/login'));
    });

    it('shows who is signed in, with a way to log out', async () => {
        await signIn();

        render(await openPage('security'));

        expect(screen.getByText('Signed in as Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    });

    it('lists the topics of the domain in order, each linking to the topic by its slug', async () => {
        await signIn();

        render(await openPage('security'));

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Security');
        const topic = screen.getByRole('link', { name: /Security topic/ });
        expect(topic).toHaveAttribute('href', '/study/topic/security-topic');
        expect(topic).toHaveTextContent('2.1');
        expect(screen.getByRole('link', { name: '← Back to study' })).toHaveAttribute('href', '/study');
    });

    it('says so when the domain has no topics yet', async () => {
        await signIn();
        catalog = {
            ...catalog,
            domains: catalog.domains.map((domain) => ({ ...domain, topics: [] })),
        };

        render(await openPage('security'));

        expect(screen.getByText('No topics available yet.')).toBeInTheDocument();
    });

    it('shows the not-found page for a domain that does not exist, as for the old identifiers', async () => {
        await signIn();

        await expect(openPage('no-such-domain')).rejects.toBeInstanceOf(NotFoundSignal);
        await expect(openPage('c2a8f0d4-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(NotFoundSignal);
    });
});

describe('the domain not-found page', () => {
    it('says the domain does not exist and leads back to the study page', () => {
        render(<DomainNotFound />);

        expect(screen.getByRole('heading', { name: 'Domain not found' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '← Back to study' })).toHaveAttribute('href', '/study');
    });
});
