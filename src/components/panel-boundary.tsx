'use client';

import { catchError, type ErrorInfo } from 'next/error';
import type { JSX } from 'react';
import { AlertBox } from './alert-box';

// Shown in place of a panel that failed. Next.js has already logged the error on the server, and its message is not
// shown here: in production the browser never receives it, and it is not written for the person using the app.
const PanelFailed = ({ what }: { what: string }, { retry }: ErrorInfo): JSX.Element => (
    <AlertBox>
        <p>We could not load {what}.</p>
        {/* Asks the server to render the panel again, which succeeds if what failed was temporary. */}
        <button type="button" onClick={() => retry()} className="mt-1 font-medium underline">
            Try again
        </button>
    </AlertBox>
);

// An error boundary for one part of a page, so that part failing leaves the rest of the page usable.
export const PanelBoundary = catchError(PanelFailed);
