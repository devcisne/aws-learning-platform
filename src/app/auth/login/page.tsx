import Link from 'next/link';
import type { JSX } from 'react';
import { signupAllowed } from '@/server/auth/auth-deps';
import { redirectIfSignedIn } from '@/server/auth/request-session';
import { AuthCard } from '../auth-card';
import { LoginForm } from './login-form';

const LoginPage = async (): Promise<JSX.Element> => {
    // Reading the session cookie also makes this page dynamic, so the registration link follows the current setting.
    await redirectIfSignedIn();

    return (
        <AuthCard title="Log in" subtitle="Access your AWS learning session.">
            <LoginForm />

            {signupAllowed() ? (
                <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                    Don&apos;t have an account?{' '}
                    <Link href="/auth/register" className="text-blue-600 hover:underline">
                        Create one
                    </Link>
                </p>
            ) : null}
        </AuthCard>
    );
};

export default LoginPage;
