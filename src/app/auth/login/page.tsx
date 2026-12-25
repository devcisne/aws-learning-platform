import type { Metadata } from 'next';
import Link from 'next/link';
import type { JSX } from 'react';
import { REGISTER_PATH } from '@/lib/paths';
import { signupAllowed } from '@/server/auth/auth-deps';
import { redirectIfSignedIn } from '@/server/auth/request-session';
import { AuthCard } from '../auth-card';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

const LoginPage = async (): Promise<JSX.Element> => {
    // Reading the session cookie also makes this page dynamic, so the registration link follows the current setting.
    await redirectIfSignedIn();

    return (
        <AuthCard title="Log in" subtitle="Pick up where you left off.">
            <LoginForm />

            {signupAllowed() ? (
                <p className="mt-6 text-muted">
                    Don&apos;t have an account?{' '}
                    <Link href={REGISTER_PATH} className="link">
                        Create one
                    </Link>
                </p>
            ) : null}
        </AuthCard>
    );
};

export default LoginPage;
