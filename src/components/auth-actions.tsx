'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';

export const AuthActions = () => {
    const { status, user, logout } = useAuth();

    if (status === 'loading') {
        return <p className="text-sm text-slate-600 dark:text-slate-300">Checking session...</p>;
    }

    if (status === 'unauthenticated') {
        return (
            <div className="flex items-center gap-3">
                <Link href="/auth/login" className="text-sm text-blue-600 hover:underline">
                    Log in
                </Link>
                <Link href="/auth/register" className="btn-primary px-3 py-1.5">
                    Create account
                </Link>
            </div>
        );
    }

    return (
        <div className="flex items-center gap-3">
            <p className="rounded-full border border-slate-200/70 bg-slate-50/70 px-3 py-1 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                Signed in as {user?.name}
            </p>
            <Link href="/progress" className="text-sm text-blue-600 hover:underline">
                Progress
            </Link>
            <button
                type="button"
                onClick={() => void logout()}
                className="btn-secondary px-3 py-1.5"
            >
                Logout
            </button>
        </div>
    );
};
