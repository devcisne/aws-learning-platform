import type { JSX, ReactNode } from 'react';
import { Suspense } from 'react';
import { PanelBoundary } from './panel-boundary';
import { PanelLoading } from './panel-loading';

type StreamedPanelProps = {
    // What the panel shows, for the message when it cannot be loaded: "your progress".
    what: string;
    loadingLabel: string;
    children: ReactNode;
};

// A part of a page that the server finishes later than the rest: the page is sent with the loading label in its place,
// and the panel replaces it when its data is ready, or the error message does when it could not be loaded. Each panel
// has its own boundaries, so one failing neither delays nor takes down another.
//
// The page must have checked the session before it renders this. Once a loading label has been sent the response has
// started, and a visitor who is not signed in can no longer be redirected with a real redirect.
export const StreamedPanel = ({ what, loadingLabel, children }: StreamedPanelProps): JSX.Element => (
    <PanelBoundary what={what}>
        <Suspense fallback={<PanelLoading label={loadingLabel} />}>{children}</Suspense>
    </PanelBoundary>
);
