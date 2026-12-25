import type { JSX, ReactNode } from 'react';

type AuthCardProps = { title: string; subtitle: string; children: ReactNode };

// The frame the login and registration pages share.
export const AuthCard = ({ title, subtitle, children }: AuthCardProps): JSX.Element => (
    <main className="app-shell flex justify-center">
        <section className="glass-card w-full max-w-md p-6 md:p-8">
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">{subtitle}</p>
            {children}
        </section>
    </main>
);
