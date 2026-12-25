import type { JSX } from 'react';

export const FormError = ({ message }: { message: string | null }): JSX.Element | null =>
    message ? (
        <p role="alert" className="text-negative">
            {message}
        </p>
    ) : null;
