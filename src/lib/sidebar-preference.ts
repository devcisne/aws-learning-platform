import { z } from 'zod';

export const SIDEBAR_COOKIE = 'sidebar';

// Written by the browser and read by the server, so it is checked like any input. The limits only keep a hand-edited
// cookie small.
const sidebarPreferenceSchema = z.object({
    hidden: z.boolean(),
    folded: z.array(z.string().max(100)).max(50),
});

export type SidebarPreference = z.infer<typeof sidebarPreferenceSchema>;

export const OPEN_SIDEBAR: SidebarPreference = { hidden: false, folded: [] };

// Anything missing or unexpected means "open". Slugs of domains the catalog lacks match nothing.
export const parseSidebarPreference = (cookieValue: string | undefined): SidebarPreference => {
    if (cookieValue === undefined) return OPEN_SIDEBAR;
    try {
        const parsed = sidebarPreferenceSchema.safeParse(JSON.parse(cookieValue));
        return parsed.success ? parsed.data : OPEN_SIDEBAR;
    } catch {
        // Not JSON: an expected failure, not worth logging.
        return OPEN_SIDEBAR;
    }
};

export const serializeSidebarPreference = (preference: SidebarPreference): string => JSON.stringify(preference);
