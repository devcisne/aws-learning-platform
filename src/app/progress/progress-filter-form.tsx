import Link from 'next/link';
import type { JSX } from 'react';
import { SelectField } from '@/components/select-field';
import { TextField } from '@/components/text-field';
import { capitalize } from '@/lib/capitalize';
import { PROGRESS_PATH } from '@/lib/paths';
import { QUIZ_MODES } from '@/server/quiz/attempt-values';
import { MAX_RECENT_LIMIT, type FilterErrors } from '@/server/progress/filters';

// What is in the address, as text, so the form shows what was typed even where it was not valid.
export type FilterValues = { mode: string; from: string; to: string; recentLimit: string };

type ProgressFilterFormProps = {
    values: FilterValues;
    errors: FilterErrors;
};

// A plain GET form: it works without JavaScript, and the filters live in the address, so a filtered view can be
// reloaded, shared and reached with the back button. Each invalid filter is marked next to its control.
// The fields are uncontrolled, and React does not change what a field shows when only its default changes, so a
// navigation that does not load the page (Reset, the back button) would leave the old text in them. Keying the form
// on the values makes it start over from the address.
export const ProgressFilterForm = ({ values, errors }: ProgressFilterFormProps): JSX.Element => (
    <form
        key={JSON.stringify(values)}
        method="get"
        action={PROGRESS_PATH}
        aria-label="Filter progress"
        className="mt-8 grid gap-5 sm:grid-cols-2"
    >
        <SelectField label="Mode" name="mode" defaultValue={values.mode} error={errors.mode}>
            <option value="">All modes</option>
            {QUIZ_MODES.map((mode) => (
                <option key={mode} value={mode}>
                    {capitalize(mode)}
                </option>
            ))}
        </SelectField>
        {/* The days are UTC days, whatever time zone the visitor is in. */}
        <TextField label="From (UTC)" type="date" name="from" defaultValue={values.from} error={errors.from} />
        <TextField label="To (UTC)" type="date" name="to" defaultValue={values.to} error={errors.to} />
        <TextField
            label="Recent attempts"
            type="number"
            name="recentLimit"
            min={1}
            max={MAX_RECENT_LIMIT}
            defaultValue={values.recentLimit}
            error={errors.recentLimit}
        />

        <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" className="btn-primary">
                Apply filters
            </button>
            <Link href={PROGRESS_PATH} className="btn-secondary">
                Reset
            </Link>
        </div>
    </form>
);
