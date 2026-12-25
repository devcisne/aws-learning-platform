import type { ComponentProps, JSX } from 'react';
import { useId } from 'react';

const INPUT_CLASS =
    'w-full rounded-xl border border-slate-300/80 bg-white/80 px-3 py-2.5 text-sm shadow-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-900/60 dark:focus:border-blue-400 dark:focus:ring-blue-900/40';

type TextFieldProps = Omit<ComponentProps<'input'>, 'className' | 'id'> & {
    label: string;
    // The message for this field, shown under it and announced with it.
    error?: string;
};

// A labelled input. Spread React Hook Form's `register(...)` result into it. An error is tied to the input with
// aria-describedby, so a screen reader reads it with the field.
export const TextField = ({ label, error, ...inputProps }: TextFieldProps): JSX.Element => {
    const errorId = useId();
    return (
        <div className="text-sm">
            <label className="block">
                <span className="mb-1 block font-medium">{label}</span>
                <input
                    {...inputProps}
                    className={INPUT_CLASS}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                />
            </label>
            {error ? (
                <p id={errorId} className="mt-1 text-sm text-red-600">
                    {error}
                </p>
            ) : null}
        </div>
    );
};
