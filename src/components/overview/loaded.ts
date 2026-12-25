// What a part of the overview waits for. A failure is settled into a value, not left as a rejected promise, so a part
// that nobody has read yet (it is not rendered while another one is) can never be an unhandled rejection, and each
// part decides for itself what to show when its own data is missing.
export type Loaded<T> = { ok: true; data: T } | { ok: false };

// Starts reading now and does not throw. The failure is logged here, once, however many parts show it.
export const load = async <T>(what: string, read: () => Promise<T>): Promise<Loaded<T>> => {
    try {
        return { ok: true, data: await read() };
    } catch (error) {
        console.error(`[study] Could not load ${what}`, error);
        return { ok: false };
    }
};
