import { useState, type JSX, type ReactNode } from 'react';
import { PanelFrame } from '@/components/app-shell/panel-frame';
import { MAIN_CONTENT_ID, SkipLink } from '@/components/skip-link';

type ExamShellProps = {
    status: ReactNode;
    // Given a function that closes the menu of small screens: it would otherwise stay open over the question.
    panel: (closeMenu: () => void) => ReactNode;
    actionBar: ReactNode;
    children: ReactNode;
};

const PANEL_ID = 'exam-panel';

// Whether the panel is hidden lives here and nowhere else: an exam always opens with it visible, and hiding it never
// touches the sidebar's cookie, because the choice is about this exam only.
export const ExamShell = ({ status, panel, actionBar, children }: ExamShellProps): JSX.Element => {
    const [collapsed, setCollapsed] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    return (
        <div className="min-h-screen lg:flex">
            <SkipLink />
            <PanelFrame
                id={PANEL_ID}
                collapsed={collapsed}
                onToggleCollapsed={() => setCollapsed(!collapsed)}
                menuOpen={menuOpen}
                onToggleMenu={() => setMenuOpen(!menuOpen)}
                hideLabel="Hide question list"
                showLabel="Show question list"
                menuLabel="Questions"
            >
                {panel(() => setMenuOpen(false))}
            </PanelFrame>
            <div className="flex min-h-screen min-w-0 flex-1 flex-col">
                {status}
                <main
                    id={MAIN_CONTENT_ID}
                    tabIndex={-1}
                    className="mx-auto w-full max-w-[43.75rem] flex-1 px-6 py-8 focus:outline-none"
                >
                    {children}
                </main>
                {actionBar}
            </div>
        </div>
    );
};
