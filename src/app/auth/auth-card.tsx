import type { JSX, ReactNode } from 'react';

type AuthCardProps = { title: string; subtitle: string; children: ReactNode };

// The frame the login and registration pages share. A visitor is not signed in, so there is no sidebar: the form sits
// alone on the page, with no box around it.
export const AuthCard = ({ title, subtitle, children }: AuthCardProps): JSX.Element => (
    <main className="mx-auto w-full max-w-md px-6 py-16 md:py-24">
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
        {children}
    </main>
);
