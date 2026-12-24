'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent, JSX } from 'react';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';

const LoginPage = (): JSX.Element => {
    const router = useRouter();
    const { login, status } = useAuth();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setIsSubmitting(true);

        try {
            await login({ email, password });
            router.push('/study');
        } catch (submissionError) {
            const message = submissionError instanceof Error ? submissionError.message : 'Login failed';
            setError(message);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (status === 'loading') {
        return (
            <main className="app-shell">
                <section className="glass-card max-w-md p-6">Checking session...</section>
            </main>
        );
    }

    return (
        <main className="app-shell flex justify-center">
            <section className="glass-card w-full max-w-md p-6 md:p-8">
                <h1 className="page-title">Log in</h1>
                <p className="page-subtitle">Access your AWS learning session.</p>

                <form className="mt-6 space-y-4" onSubmit={(event) => void onSubmit(event)}>
                    <label className="block text-sm">
                        <span className="mb-1 block font-medium">Email</span>
                        <input
                            className="w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40"
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            required
                        />
                    </label>

                    <label className="block text-sm">
                        <span className="mb-1 block font-medium">Password</span>
                        <input
                            className="w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40"
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                        />
                    </label>

                    {error ? <p className="text-sm text-red-600">{error}</p> : null}

                    <button type="submit" disabled={isSubmitting} className="btn-primary">
                        {isSubmitting ? 'Logging in...' : 'Log in'}
                    </button>
                </form>

                <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                    Don&apos;t have an account?{' '}
                    <Link href="/auth/register" className="text-blue-600 hover:underline">
                        Create one
                    </Link>
                </p>
            </section>
        </main>
    );
};

export default LoginPage;
