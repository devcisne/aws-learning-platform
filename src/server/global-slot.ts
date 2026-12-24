import 'server-only';

export type GlobalSlot<T> = { get: () => T | undefined; set: (value: T | undefined) => void };

// Next.js bundles instrumentation.ts apart from the pages, so a module-level variable would not be shared
// between the startup hook and request handling. A slot on the global object is.
export const globalSlot = <T>(name: string): GlobalSlot<T> => {
    const key = Symbol.for(name);
    const slots = globalThis as typeof globalThis & Record<symbol, unknown>;
    return {
        // Only `set` writes the slot, and it takes a T, so what `get` reads back is a T.
        get: () => slots[key] as T | undefined,
        set: (value) => {
            slots[key] = value;
        },
    };
};
