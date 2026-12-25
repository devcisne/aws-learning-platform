import { z } from 'zod';
import { DomainError } from '../errors';
import { QUIZ_MODES } from '../quiz/attempt-values';

// This module has no server-only code on purpose: the progress page validates the address with the very schema the
// domain functions apply again.

export const DEFAULT_RECENT_LIMIT = 10;
export const MAX_RECENT_LIMIT = 50;
export const DEFAULT_RECOMMENDATION_LIMIT = 5;
export const MAX_RECOMMENDATION_LIMIT = 20;
export const DEFAULT_MIN_ANSWERED = 3;
export const MAX_MIN_ANSWERED = 100;

const MODE_MESSAGE = 'Choose topic, mixed or exam.';
const DATE_MESSAGE = 'Use a real calendar date such as 2026-12-24.';
const RECENT_LIMIT_MESSAGE = `Use a whole number from 1 to ${MAX_RECENT_LIMIT}.`;

// A plain GET form sends every field, blank ones as an empty value. Blank means "not filtered".
const blankIsMissing = (value: unknown): unknown => (value === '' ? undefined : value);
const optionalFilter = <Schema extends z.ZodType>(schema: Schema) => z.preprocess(blankIsMissing, schema.optional());

// A number, or the digits of one as an address carries them. Anything else, such as "1e1" or "1.5", stays as it
// is and fails the integer check.
const numberFromDigits = (value: unknown): unknown =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;

const mode = optionalFilter(z.enum(QUIZ_MODES, { error: MODE_MESSAGE }));
const calendarDay = z.iso.date({ error: DATE_MESSAGE });
const isCalendarDay = (value: unknown): value is string => calendarDay.safeParse(value).success;

export const progressFiltersSchema = z
    .object({
        mode,
        from: optionalFilter(calendarDay),
        to: optionalFilter(calendarDay),
        recentLimit: z.preprocess(
            (value) => numberFromDigits(blankIsMissing(value)),
            z
                .int({ error: RECENT_LIMIT_MESSAGE })
                .min(1, RECENT_LIMIT_MESSAGE)
                .max(MAX_RECENT_LIMIT, RECENT_LIMIT_MESSAGE)
                .default(DEFAULT_RECENT_LIMIT),
        ),
    })
    // A range that ends before it starts matches nothing, which would look like "no attempts". It is refused instead.
    // ISO dates order as text. A date that is invalid already has its own message, and Zod still runs this check.
    .refine(({ from, to }) => !(isCalendarDay(from) && isCalendarDay(to)) || from <= to, {
        error: 'The end date must not be before the start date.',
        path: ['to'],
    });
export type ProgressFilters = z.output<typeof progressFiltersSchema>;

export const recommendationOptionsSchema = z.object({
    mode,
    limit: z
        .int({ error: `Use a whole number from 1 to ${MAX_RECOMMENDATION_LIMIT}.` })
        .min(1, `Use a whole number from 1 to ${MAX_RECOMMENDATION_LIMIT}.`)
        .max(MAX_RECOMMENDATION_LIMIT, `Use a whole number from 1 to ${MAX_RECOMMENDATION_LIMIT}.`)
        .default(DEFAULT_RECOMMENDATION_LIMIT),
    minAnswered: z
        .int({ error: `Use a whole number from 1 to ${MAX_MIN_ANSWERED}.` })
        .min(1, `Use a whole number from 1 to ${MAX_MIN_ANSWERED}.`)
        .max(MAX_MIN_ANSWERED, `Use a whole number from 1 to ${MAX_MIN_ANSWERED}.`)
        .default(DEFAULT_MIN_ANSWERED),
});
export type RecommendationOptions = z.output<typeof recommendationOptionsSchema>;

// What is wrong, by the name of the filter, in words for the person using the page.
export type FilterErrors = Readonly<Partial<Record<string, string>>>;

export type Parsed<Value> = { ok: true; value: Value } | { ok: false; errors: FilterErrors };

// The first problem of each filter. Nothing is dropped silently, so no invalid filter can end as unfiltered results.
export const parseFilters = <Schema extends z.ZodType>(schema: Schema, input: unknown): Parsed<z.output<Schema>> => {
    const result = schema.safeParse(input);
    if (result.success) return { ok: true, value: result.data };
    const errors: Partial<Record<string, string>> = {};
    for (const issue of result.error.issues) {
        // An issue without a path is about the input as a whole, which is not an object of filters.
        const name = String(issue.path[0] ?? 'filters');
        errors[name] ??= issue.message;
    }
    return { ok: false, errors };
};

// The expected failure of the domain functions. `fields` is what the page puts next to each control.
export class InvalidFilterError extends DomainError {
    constructor(readonly fields: FilterErrors) {
        super(
            'invalid',
            `Invalid filter: ${Object.entries(fields)
                .map(([name, message]) => `${name} (${message})`)
                .join(', ')}`,
        );
        this.name = 'InvalidFilterError';
    }
}

export const requireValid = <Value>(parsed: Parsed<Value>): Value => {
    if (!parsed.ok) throw new InvalidFilterError(parsed.errors);
    return parsed.value;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// The first millisecond of a calendar day in UTC. Parsed as text, because `Date.UTC` reads years 0-99 as 1900-1999.
const startOfDay = (day: string): number => Date.parse(`${day}T00:00:00.000Z`);

// `from` and `to` are both included in full: the range runs from the start of `from` up to, but not including, the
// start of the day after `to`.
export const finishedAtRange = ({
    from,
    to,
}: Pick<ProgressFilters, 'from' | 'to'>): { start?: number; end?: number } => ({
    start: from === undefined ? undefined : startOfDay(from),
    end: to === undefined ? undefined : startOfDay(to) + DAY_MS,
});
