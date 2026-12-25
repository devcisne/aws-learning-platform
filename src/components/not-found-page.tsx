import type { JSX } from 'react';
import { requireUser } from '@/server/auth/request-session';
import { AppShell } from './app-shell/app-shell';

type NotFoundPageProps = { title: string; message: string };

// What the not-found pages of signed-in pages show. They are in the shell, so the sidebar is the way out and the page
// has no link of its own. The session is checked like on every other page: a visitor without one is sent to log in.
export const NotFoundPage = async ({ title, message }: NotFoundPageProps): Promise<JSX.Element> => {
    const user = await requireUser();

    return (
        <AppShell user={user}>
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">{message}</p>
        </AppShell>
    );
};
