import { vi } from 'vitest';

// Stand-ins for the parts of Next.js that only exist inside a request, for tests of code that reads the session
// cookie or redirects. Use them from the factory of `vi.mock`:
//   vi.mock('next/headers', async () => (await import('@/test/next-mocks')).nextHeadersMock());
//   vi.mock('next/navigation', async () => (await import('@/test/next-mocks')).nextNavigationMock());

export type CookieOptions = {
    httpOnly?: boolean;
    sameSite?: string;
    path?: string;
    secure?: boolean;
    expires?: Date;
};

export const cookieJar = {
    values: new Map<string, string>(),
    set: vi.fn<(name: string, value: string, options: CookieOptions) => void>(),
    delete: vi.fn<(name: string) => void>(),
    // Empties the jar and forgets the calls, for `beforeEach`.
    reset(): void {
        this.values.clear();
        this.set.mockClear();
        this.delete.mockClear();
    },
};

// `redirect` never returns: it throws, which Next.js turns into a redirect response.
export class Redirected extends Error {
    constructor(readonly path: string) {
        super(`redirected to ${path}`);
    }
}

export const nextHeadersMock = (): { cookies: () => Promise<unknown> } => ({
    cookies: () =>
        Promise.resolve({
            get: (name: string) =>
                cookieJar.values.has(name) ? { name, value: cookieJar.values.get(name) } : undefined,
            set: cookieJar.set,
            delete: cookieJar.delete,
        }),
});

// `notFound` never returns either: Next.js turns what it throws into the not-found page.
export class NotFoundSignal extends Error {
    constructor() {
        super('not found');
    }
}

export const nextNavigationMock = (): {
    redirect: (path: string) => never;
    notFound: () => never;
    unstable_rethrow: (error: unknown) => void;
} => ({
    redirect: (path) => {
        throw new Redirected(path);
    },
    notFound: () => {
        throw new NotFoundSignal();
    },
    unstable_rethrow: (error) => {
        if (error instanceof Redirected || error instanceof NotFoundSignal) throw error;
    },
});
