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
        <AuthCard title="Create account" subtitle="Study for the AWS Developer exam.">
            <RegisterForm />

            <p className="mt-6 text-muted">
                Already have an account?{' '}
                <Link href={LOGIN_PATH} className="link">
                    Log in
                </Link>
            </p>
        </AuthCard>
    );
};

export default RegisterPage;
