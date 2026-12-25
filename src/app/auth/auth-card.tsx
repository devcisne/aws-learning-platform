import type { JSX, ReactNode } from 'react';

type AuthCardProps = { title: string; subtitle: string; children: ReactNode };

// A visitor is not signed in, so there is no sidebar.
export const AuthCard = ({ title, subtitle, children }: AuthCardProps): JSX.Element => (
    <main className="mx-auto w-full max-w-md px-6 py-16 md:py-24">
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
        {children}
    </main>
);
