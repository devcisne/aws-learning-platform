import type { ComponentProps, JSX } from 'react';
import { Field, FIELD_CONTROL_CLASS, type FieldProps } from './field';

type TextFieldProps = Omit<ComponentProps<'input'>, 'className' | 'id'> & FieldProps;

// A labelled input. Spread React Hook Form's `register(...)` result into it. An error is tied to the input with
// aria-describedby, so a screen reader reads it with the field.
export const TextField = ({ label, error, hint, ...inputProps }: TextFieldProps): JSX.Element => (
    <Field label={label} error={error} hint={hint}>
        {(aria) => <input {...inputProps} {...aria} className={FIELD_CONTROL_CLASS} />}
    </Field>
);
