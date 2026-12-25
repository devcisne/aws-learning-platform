import { useState, type JSX, type ReactNode } from 'react';
import { PanelFrame } from '@/components/app-shell/panel-frame';
import { MAIN_CONTENT_ID, SkipLink } from '@/components/skip-link';

type ExamShellProps = {
    // Time left and the count of answered questions, above the question at all times.
    status: ReactNode;
    // The numbered question list and "Finish exam". It is given a function that closes the menu of small screens, to
    // call when something in the panel has been chosen: the menu would otherwise stay open over the question.
    panel: (closeMenu: () => void) => ReactNode;
    actionBar: ReactNode;
    children: ReactNode;
};

const PANEL_ID = 'exam-panel';

// The page of a running exam: the panel beside the question, which can be hidden with the same button as the sidebar's
// (and is a menu on small screens), and in the column the status bar, the question and the action bar.
// Whether the panel is hidden lives here and nowhere else: an exam always opens with the panel visible, and hiding it
// never touches the sidebar's cookie, because the sidebar is not on this page and the choice is about this exam only.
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
