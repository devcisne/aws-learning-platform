import Link from 'next/link';
import type { JSX } from 'react';
import { logOut } from '@/app/auth/actions';
import { PROGRESS_PATH } from '@/lib/paths';
import type { AuthUser } from '@/server/auth/types';
import { Badge } from './badge';

// Logout is a form that posts to a Server Action, so it works without any client-side code.
export const AuthActions = ({ user }: { user: AuthUser }): JSX.Element => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Badge className="px-3 py-1 text-sm font-normal">Signed in as {user.name}</Badge>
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
