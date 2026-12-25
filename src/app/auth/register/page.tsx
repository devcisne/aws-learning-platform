import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { JSX } from 'react';
import { LOGIN_PATH } from '@/lib/paths';
import { signupAllowed } from '@/server/auth/auth-deps';
import { redirectIfSignedIn } from '@/server/auth/request-session';
import { AuthCard } from '../auth-card';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Create account' };

const RegisterPage = async (): Promise<JSX.Element> => {
    // Reading the session cookie also makes this page dynamic, so the setting is read on every request.
    await redirectIfSignedIn();
    // The action refuses too; this only spares a visitor a form that cannot work.
    if (!signupAllowed()) redirect(LOGIN_PATH);

    return (
        <AuthCard title="Create account" subtitle="Start your AWS learning journey.">
            <RegisterForm />

            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                Already have an account?{' '}
                <Link href={LOGIN_PATH} className="text-blue-700 hover:underline dark:text-blue-300">
                    Log in
                </Link>
            </p>
        </AuthCard>
    );
};

export default RegisterPage;
