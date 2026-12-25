import type { JSX, ReactNode } from 'react';
import { useId } from 'react';

// How an input or a select looks, shared by the fields built on `Field`. An invalid one also gets a thicker border, so
// the state is not shown by color alone.
export const FIELD_CONTROL_CLASS =
    'w-full rounded-xl border border-control bg-panel px-3.5 py-3 text-base text-ink aria-invalid:border-2 aria-invalid:border-negative';

export type FieldProps = {
    label: string;
    // The message for this field, shown under it and announced with it.
    error?: string;
    // Help for this field, announced with it.
    hint?: string | null;
};

type ControlAria = { 'aria-invalid': true | undefined; 'aria-describedby': string | undefined };

// The label, hint and error of a form control, and the aria attributes that tie them to it, so a screen reader reads
// them with the control. `children` receives those attributes to put on the control.
export const Field = ({
    label,
    error,
    hint,
    children,
}: FieldProps & { children: (aria: ControlAria) => ReactNode }): JSX.Element => {
    const hintId = useId();
    const errorId = useId();
    const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
    return (
        <div>
            <label className="block">
                <span className="mb-1.5 block font-medium">{label}</span>
                {children({ 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy || undefined })}
            </label>
            {hint ? (
                <p id={hintId} className="mt-1.5 text-sm text-muted">
                    {hint}
                </p>
            ) : null}
            {error ? (
                <p id={errorId} className="mt-1.5 text-sm text-negative">
                    {error}
                </p>
            ) : null}
        </div>
    );
};
