import Link from 'next/link';
import type { JSX } from 'react';
import { SelectField } from '@/components/select-field';
import { TextField } from '@/components/text-field';
import { MAX_RECENT_LIMIT, type FilterErrors } from '@/server/progress/filters';

// What is in the address, as text, so the form shows what was typed even where it was not valid.
export type FilterValues = { mode: string; from: string; to: string; recentLimit: string };

type ProgressFilterFormProps = {
    values: FilterValues;
    errors: FilterErrors;
};

// A plain GET form: it works without JavaScript, and the filters live in the address, so a filtered view can be
// reloaded, shared and reached with the back button. Each invalid filter is marked next to its control.
export const ProgressFilterForm = ({ values, errors }: ProgressFilterFormProps): JSX.Element => (
    <form
        method="get"
        action="/progress"
        className="mt-4 grid gap-3 rounded-xl border border-slate-200/80 bg-white/70 p-4 md:grid-cols-4 dark:border-slate-700/70 dark:bg-slate-900/50"
    >
        <SelectField label="Mode" name="mode" defaultValue={values.mode} error={errors.mode}>
            <option value="">All modes</option>
            <option value="topic">Topic</option>
            <option value="mixed">Mixed</option>
            <option value="exam">Exam</option>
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

        <div className="md:col-span-4 flex gap-2">
            <button
                type="submit"
                className="inline-flex rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
                Apply filters
            </button>
            <Link
                href="/progress"
                className="inline-flex rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800"
            >
                Reset
            </Link>
        </div>
    </form>
);
