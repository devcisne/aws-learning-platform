'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { useAuth } from '@/lib/auth-context';

const LoginPage = () => {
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
        return <main className="mx-auto max-w-md p-6">Checking session...</main>;
    }

    return (
        <main className="mx-auto max-w-md p-6">
            <h1 className="text-2xl font-semibold">Log in</h1>
            <p className="mt-2 text-sm text-gray-600">Access your AWS learning session.</p>

            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Email</span>
                    <input
                        className="w-full rounded border px-3 py-2"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                    />
                </label>

                <label className="block text-sm">
                    <span className="mb-1 block font-medium">Password</span>
                    <input
                        className="w-full rounded border px-3 py-2"
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                    />
                </label>

                {error ? <p className="text-sm text-red-600">{error}</p> : null}

                <button
                    type="submit"
                    disabled={isSubmitting}
                    className="rounded bg-black px-4 py-2 text-white hover:bg-gray-800 disabled:opacity-60"
                >
                    {isSubmitting ? 'Logging in...' : 'Log in'}
                </button>
            </form>

            <p className="mt-4 text-sm text-gray-600">
                Don&apos;t have an account?{' '}
                <Link href="/auth/register" className="text-blue-600 hover:underline">
                    Create one
                </Link>
            </p>
        </main>
    );
};

export default LoginPage;
