import { readSidebarPreference, writeSidebarPreference } from './sidebar-store';
import type { SidebarPreference } from './sidebar-preference';

// Each change starts from what the cookie holds now, so folding a domain never undoes hiding the sidebar.
const remember = (change: (current: SidebarPreference) => SidebarPreference): void =>
    writeSidebarPreference(change(readSidebarPreference()));

export const rememberSidebarHidden = (hidden: boolean): void => remember((current) => ({ ...current, hidden }));

export const rememberDomainFolded = (domainSlug: string, folded: boolean): void =>
    remember((current) => ({
        ...current,
        folded: folded
            ? [...new Set([...current.folded, domainSlug])]
            : current.folded.filter((slug) => slug !== domainSlug),
    }));
