import type { ComponentProps, JSX } from 'react';
import { Field, FIELD_CONTROL_CLASS, type FieldProps } from './field';

type SelectFieldProps = Omit<ComponentProps<'select'>, 'className' | 'id'> & FieldProps;

// A labelled select, wired like `TextField`. Spread React Hook Form's `register(...)` result into it and give it
// `<option>`s (or `<optgroup>`s) as children.
export const SelectField = ({ label, error, hint, children, ...selectProps }: SelectFieldProps): JSX.Element => (
    <Field label={label} error={error} hint={hint}>
        {(aria) => (
            <select {...selectProps} {...aria} className={FIELD_CONTROL_CLASS}>
                {children}
            </select>
        )}
    </Field>
);
