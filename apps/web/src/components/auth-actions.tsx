'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';

export const AuthActions = () => {
    const { status, user, logout } = useAuth();

    if (status === 'loading') {
        return <p className="text-sm text-gray-600">Checking session...</p>;
    }

    if (status === 'unauthenticated') {
        return (
            <div className="flex items-center gap-3">
                <Link href="/auth/login" className="text-sm text-blue-600 hover:underline">
                    Log in
                </Link>
                <Link
                    href="/auth/register"
                    className="rounded bg-black px-3 py-1.5 text-sm text-white hover:bg-gray-800"
                >
                    Create account
                </Link>
            </div>
        );
    }

    return (
        <div className="flex items-center gap-3">
            <p className="text-sm text-gray-700">Signed in as {user?.name}</p>
            <button
                type="button"
                onClick={() => void logout()}
                className="rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
            >
                Logout
            </button>
        </div>
    );
};
