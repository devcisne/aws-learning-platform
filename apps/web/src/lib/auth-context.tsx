'use client';

import {
    AuthSessionResponseDto,
    AuthUser,
} from '@aws-learning-platform/types';
import {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react';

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
    refreshSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function readJson(response: Response): Promise<{ message?: string } & Partial<AuthSessionResponseDto>> {
    return (await response.json()) as { message?: string } & Partial<AuthSessionResponseDto>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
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

    const refreshSession = useCallback(async () => {
        const response = await fetch('/api/auth/refresh', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
        });

        if (!response.ok) {
            clearSession();
            return;
        }

        const data = await readJson(response);
        if (!data.accessToken || !data.user) {
            clearSession();
            return;
        }

        applySession({ accessToken: data.accessToken, user: data.user });
    }, [applySession, clearSession]);

    useEffect(() => {
        void refreshSession();
    }, [refreshSession]);

    const login = useCallback(async (payload: LoginPayload) => {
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
    }, [applySession]);

    const register = useCallback(async (payload: RegisterPayload) => {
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
    }, [applySession]);

    const logout = useCallback(async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        clearSession();
    }, [clearSession]);

    const value = useMemo<AuthContextValue>(
        () => ({
            status,
            accessToken,
            user,
            login,
            register,
            logout,
            refreshSession,
        }),
        [status, accessToken, user, login, logout, refreshSession, register],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used inside AuthProvider');
    }

    return context;
}
