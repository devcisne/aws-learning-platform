import type { JSX, ReactNode } from 'react';

type PanelFrameProps = {
    // What the buttons point to with `aria-controls`.
    id: string;
    // Large screens hide the panel; small screens open it as a menu. They are separate states.
    collapsed: boolean;
    onToggleCollapsed: () => void;
    menuOpen: boolean;
    onToggleMenu: () => void;
    hideLabel: string;
    showLabel: string;
    menuLabel: string;
    children: ReactNode;
};

const buttonClasses = 'rounded-lg border border-control bg-panel text-ink hover:bg-soft';

// Without a script the buttons do nothing, so the panel is shown and they are not.
const noScriptStyle = (id: string): string =>
    `#${id}{display:block!important}[data-needs-script]{display:none!important}`;

// The buttons are outside the box, so hiding it never hides them. `display: none` also takes the panel out of the tab
// order.
export const PanelFrame = ({
    id,
    collapsed,
    onToggleCollapsed,
    menuOpen,
    onToggleMenu,
    hideLabel,
    showLabel,
    menuLabel,
    children,
}: PanelFrameProps): JSX.Element => (
    <>
        <noscript>
            <style>{noScriptStyle(id)}</style>
        </noscript>
        <header data-needs-script className="flex items-center border-b border-line px-4 py-2 lg:hidden">
            <button
                type="button"
                onClick={onToggleMenu}
                aria-expanded={menuOpen}
                aria-controls={id}
                className={`${buttonClasses} px-3 py-1.5 font-medium`}
            >
                {menuLabel}
            </button>
        </header>
        <button
            type="button"
            data-needs-script
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls={id}
            aria-label={collapsed ? showLabel : hideLabel}
            className={`${buttonClasses} fixed top-3 left-3 z-20 flex h-10 w-10 items-center justify-center max-lg:hidden`}
        >
            <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
            >
                <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" />
                <path d="M7.75 3.75v12.5" />
            </svg>
        </button>
        <div
            id={id}
            data-collapsed={collapsed}
            data-menu={menuOpen ? 'open' : 'closed'}
            className="border-b border-line max-lg:data-[menu=closed]:hidden lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:data-[collapsed=true]:hidden"
        >
            {children}
        </div>
    </>
);
