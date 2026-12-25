'use client';

import type { JSX } from 'react';
import { useSyncExternalStore } from 'react';

export type LocalTimeProps = {
    // Milliseconds since the Unix epoch.
    at: number;
};

// The server does not know the visitor's time zone, and its own must not leak into the page. It writes the time in
// UTC, labelled as such, which is also what someone without JavaScript sees. The browser then shows it in the
// visitor's time zone. A server snapshot is what React hydrates with, so the two texts never clash.
const utcText = (at: number): string => `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

// The time zone never changes while the page is open, so there is nothing to subscribe to.
const subscribe = (): (() => void) => () => undefined;

export const LocalTime = ({ at }: LocalTimeProps): JSX.Element => {
    const text = useSyncExternalStore(
        subscribe,
        () => new Date(at).toLocaleString(),
        () => utcText(at),
    );
    return <time dateTime={new Date(at).toISOString()}>{text}</time>;
};
