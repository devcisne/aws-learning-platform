'use client';

import type { AuthSessionResponseDto, AuthUser } from '@/types/auth';
import type { JSX, ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createAuthedFetch } from './auth-http';

type LoginPayload = {
    email: string;
    password: string;
};

type RegisterPayload = {
    name: string;
    email: string;
    password: string;
};

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

type AuthContextValue = {
    status: AuthStatus;
    accessToken: string | null;
    user: AuthUser | null;
    login: (payload: LoginPayload) => Promise<void>;
    register: (payload: RegisterPayload) => Promise<void>;
    logout: () => Promise<void>;
    refreshSession: () => Promise<AuthSessionResponseDto | null>;
    authedFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const readJson = async (response: Response): Promise<{ message?: string } & Partial<AuthSessionResponseDto>> => {
    return (await response.json()) as { message?: string } & Partial<AuthSessionResponseDto>;
};

export const AuthProvider = ({ children }: { children: ReactNode }): JSX.Element => {
    const [status, setStatus] = useState<AuthStatus>('loading');
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [user, setUser] = useState<AuthUser | null>(null);

    const applySession = useCallback((session: AuthSessionResponseDto) => {
        setAccessToken(session.accessToken);
        setUser(session.user);
        setStatus('authenticated');
    }, []);

    const clearSession = useCallback(() => {
        setAccessToken(null);
        setUser(null);
        setStatus('unauthenticated');
    }, []);

    const refreshSession = useCallback(async (): Promise<AuthSessionResponseDto | null> => {
        const response = await fetch('/api/auth/refresh', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
        });

        if (!response.ok) {
            clearSession();
            return null;
        }

        const data = await readJson(response);
        if (!data.accessToken || !data.user) {
            clearSession();
            return null;
        }

        const session = { accessToken: data.accessToken, user: data.user };
        applySession(session);
        return session;
    }, [applySession, clearSession]);

    useEffect(() => {
        // False positive: refreshSession awaits a fetch before it sets any state. This context is removed in task 4.3.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void refreshSession();
    }, [refreshSession]);

    const login = useCallback(
        async (payload: LoginPayload) => {
            const response = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await readJson(response);
            if (!response.ok || !data.accessToken || !data.user) {
                throw new Error(data.message || 'Login failed');
            }

            applySession({ accessToken: data.accessToken, user: data.user });
        },
        [applySession],
    );

    const register = useCallback(
        async (payload: RegisterPayload) => {
            const response = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
            });

            const data = await readJson(response);
            if (!response.ok || !data.accessToken || !data.user) {
                throw new Error(data.message || 'Registration failed');
            }

            applySession({ accessToken: data.accessToken, user: data.user });
        },
        [applySession],
    );

    const logout = useCallback(async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        clearSession();
    }, [clearSession]);

    const authedFetch = useMemo(
        () =>
            createAuthedFetch({
                getAccessToken: () => accessToken,
                refreshSession,
            }),
        [accessToken, refreshSession],
    );

    const value = useMemo<AuthContextValue>(
        () => ({
            status,
            accessToken,
            user,
            login,
            register,
            logout,
            refreshSession,
            authedFetch,
        }),
        [status, accessToken, user, login, logout, refreshSession, register, authedFetch],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used inside AuthProvider');
    }

    return context;
};
