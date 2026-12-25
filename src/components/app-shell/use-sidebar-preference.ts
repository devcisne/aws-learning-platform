import { useSyncExternalStore } from 'react';
import { readSidebarPreference, subscribeToSidebarPreference } from '@/lib/sidebar-store';

// During server rendering and hydration React uses the second value, what the server read from the cookie, so the
// first HTML and the hydrated page agree. After that it uses the cookie as the browser has it now.

export const useSidebarHidden = (hiddenOnServer: boolean): boolean =>
    useSyncExternalStore(
        subscribeToSidebarPreference,
        () => readSidebarPreference().hidden,
        () => hiddenOnServer,
    );

export const useDomainFolded = (domainSlug: string, foldedOnServer: boolean): boolean =>
    useSyncExternalStore(
        subscribeToSidebarPreference,
        () => readSidebarPreference().folded.includes(domainSlug),
        () => foldedOnServer,
    );
