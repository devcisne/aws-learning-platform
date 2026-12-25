import type { JSX, ReactNode } from 'react';
import type { AuthUser } from '@/server/auth/types';
import { AuthActions } from './auth-actions';
import { BackLink } from './back-link';

type PageFrameProps = {
    // The signed-in user, from the page, which has already required a session.
    user: AuthUser;
    back?: { href: string; to: string };
    // Centers the card vertically, for the home page.
    centered?: boolean;
    children: ReactNode;
};

// What every page of a signed-in user shares: the bar with who is signed in, at the top and away from the buttons of
// the page, an optional way back, and the card the page's content goes in.
export const PageFrame = ({ user, back, centered = false, children }: PageFrameProps): JSX.Element => (
    <main className={`app-shell${centered ? ' flex min-h-screen flex-col justify-center' : ''}`}>
        <div className="mb-3">
            <AuthActions user={user} />
        </div>
        {back ? <BackLink {...back} /> : null}
        <section className="glass-card mt-3 p-6 md:p-8">{children}</section>
    </main>
);
