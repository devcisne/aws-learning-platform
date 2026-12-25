import Link from 'next/link';
import type { JSX } from 'react';
import { logOut } from '@/app/auth/actions';
import { PROGRESS_PATH } from '@/lib/paths';
import type { AuthUser } from '@/server/auth/types';

// Logout is a form that posts to a Server Action, so it works without any client-side code.
export const AuthActions = ({ user }: { user: AuthUser }): JSX.Element => (
    <div className="flex items-center gap-3">
        <p className="rounded-full border border-slate-200/70 bg-slate-50/70 px-3 py-1 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
            Signed in as {user.name}
        </p>
        <Link href={PROGRESS_PATH} className="text-sm text-blue-700 hover:underline dark:text-blue-300">
            Progress
        </Link>
        <form action={logOut}>
            <button type="submit" className="btn-secondary px-3 py-1.5">
                Logout
            </button>
        </form>
    </div>
);
