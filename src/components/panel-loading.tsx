import type { JSX } from 'react';

// What a panel shows while the server is still working on it. `role="status"` has screen readers announce it.
export const PanelLoading = ({ label }: { label: string }): JSX.Element => (
    <p role="status" className="text-muted">
        {label}
    </p>
);
