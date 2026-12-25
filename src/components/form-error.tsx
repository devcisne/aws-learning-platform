import type { JSX } from 'react';

// An error about the whole form, such as a refused login. Shown only when there is one.
export const FormError = ({ message }: { message: string | null }): JSX.Element | null =>
    message ? (
        <p role="alert" className="text-sm text-red-600">
            {message}
        </p>
    ) : null;
