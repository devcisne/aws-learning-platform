import {
    parseSidebarPreference,
    serializeSidebarPreference,
    SIDEBAR_COOKIE,
    type SidebarPreference,
} from './sidebar-preference';

// The cookie as the browser's source of truth, shaped for useSyncExternalStore. The page the router restores on Back
// was rendered with the cookie of its time, so what the server passed down can be stale; reading the cookie again is
// what keeps the sidebar right. Nothing in it is sensitive, so it is not HttpOnly, and it is per browser on purpose.
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

type Snapshot = { cookieValue: string | undefined; preference: SidebarPreference };

let snapshot: Snapshot | undefined;
const listeners = new Set<() => void>();

const cookieValue = (): string | undefined => {
    const entry = document.cookie.split('; ').find((pair) => pair.startsWith(`${SIDEBAR_COOKIE}=`));
    if (entry === undefined) return undefined;
    try {
        return decodeURIComponent(entry.slice(SIDEBAR_COOKIE.length + 1));
    } catch {
        // A broken escape, which only a hand-edited cookie has. The next write replaces it.
        return undefined;
    }
};

// The same object until the cookie changes, because React compares snapshots by identity.
export const readSidebarPreference = (): SidebarPreference => {
    const current = cookieValue();
    if (snapshot === undefined || snapshot.cookieValue !== current) {
        snapshot = { cookieValue: current, preference: parseSidebarPreference(current) };
    }
    return snapshot.preference;
};

export const writeSidebarPreference = (next: SidebarPreference): void => {
    document.cookie = `${SIDEBAR_COOKIE}=${encodeURIComponent(serializeSidebarPreference(next))}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
    // Kept with whatever the cookie reads as now: if the browser refused it, the choice still holds for this page.
    snapshot = { cookieValue: cookieValue(), preference: next };
    for (const listener of listeners) listener();
};

export const subscribeToSidebarPreference = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
