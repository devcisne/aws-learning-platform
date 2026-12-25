import type { JSX, ReactNode } from 'react';
import type { AuthUser } from '@/server/auth/types';

type AppShellStandInProps = { user: AuthUser; currentPath?: string; children: ReactNode };

// A stand-in for AppShell, an async Server Component that only the server can render. It shows what the page asked
// for: whose page it is, which link it marks, and the content. Use it from the factory of `vi.mock`:
//   vi.mock('@/components/app-shell/app-shell', async () => (await import('@/test/app-shell-mock')).appShellMock());
export const appShellMock = (): { AppShell: (props: AppShellStandInProps) => JSX.Element } => ({
    AppShell: ({ user, currentPath, children }) => (
        <div data-testid="app-shell" data-current-path={currentPath}>
            <p>Page of {user.name}</p>
            <main>{children}</main>
        </div>
    ),
});
