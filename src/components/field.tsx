import type { JSX, ReactNode } from 'react';
import { useId } from 'react';

// How an input or a select looks, shared by the fields built on `Field`.
export const FIELD_CONTROL_CLASS =
    'w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-hidden transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40';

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
        <div className="text-sm">
            <label className="block">
                <span className="mb-1 block font-medium">{label}</span>
                {children({ 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy || undefined })}
            </label>
            {hint ? (
                <p id={hintId} className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {hint}
                </p>
            ) : null}
            {error ? (
                <p id={errorId} className="mt-1 text-sm text-red-700 dark:text-red-300">
                    {error}
                </p>
            ) : null}
        </div>
    );
};
