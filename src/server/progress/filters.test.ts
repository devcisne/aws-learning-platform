import { describe, expect, it } from 'vitest';
import {
    InvalidFilterError,
    parseFilters,
    progressFiltersSchema,
    recommendationOptionsSchema,
    requireValid,
    type Parsed,
    type ProgressFilters,
    type RecommendationOptions,
} from './filters';

const aMessage: unknown = expect.any(String);

const parseProgress = (input: unknown): Parsed<ProgressFilters> => parseFilters(progressFiltersSchema, input);

const errorsOf = (input: unknown): Partial<Record<string, string>> => {
    const parsed = parseProgress(input);
    if (parsed.ok) throw new Error(`Expected invalid filters, got ${JSON.stringify(parsed.value)}`);
    return parsed.errors;
};

describe('progress filters', () => {
    it('are all optional and default the recent limit to 10', () => {
        expect(parseProgress({})).toEqual({ ok: true, value: { recentLimit: 10 } });
    });

    it('accept every part, taking the limit from a number or from the text a URL carries', () => {
        const expected = { ok: true, value: { mode: 'exam', from: '2026-12-01', to: '2026-12-24', recentLimit: 7 } };

        expect(parseProgress({ mode: 'exam', from: '2026-12-01', to: '2026-12-24', recentLimit: 7 })).toEqual(expected);
        expect(parseProgress({ mode: 'exam', from: '2026-12-01', to: '2026-12-24', recentLimit: '7' })).toEqual(
            expected,
        );
    });

    it('treat the empty values a plain GET form sends for blank fields as missing', () => {
        expect(parseProgress({ mode: '', from: '', to: '', recentLimit: '' })).toEqual({
            ok: true,
            value: { recentLimit: 10 },
        });
    });

    it('ignore parameters they do not know', () => {
        expect(parseProgress({ page: '2' })).toEqual({ ok: true, value: { recentLimit: 10 } });
    });

    it('accept a range of one day, and both ends of the allowed limit', () => {
        expect(parseProgress({ from: '2026-12-24', to: '2026-12-24', recentLimit: 1 }).ok).toBe(true);
        expect(parseProgress({ recentLimit: 50 }).ok).toBe(true);
    });

    it('accept a leap day only in a leap year', () => {
        expect(parseProgress({ from: '2028-02-29' }).ok).toBe(true);
        expect(Object.keys(errorsOf({ from: '2026-02-29' }))).toEqual(['from']);
    });

    describe('name the filter that is invalid', () => {
        it.each([
            ['mode', { mode: 'daily' }],
            ['mode', { mode: 'Exam' }],
            ['from', { from: '2026-02-30' }],
            ['from', { from: '2026-13-01' }],
            ['from', { from: '24/12/2026' }],
            ['from', { from: '2026-12-24T10:00:00Z' }],
            ['to', { to: 'yesterday' }],
            ['to', { to: '2026-04-31' }],
            ['recentLimit', { recentLimit: '0' }],
            ['recentLimit', { recentLimit: '51' }],
            ['recentLimit', { recentLimit: 0 }],
            ['recentLimit', { recentLimit: '1.5' }],
            ['recentLimit', { recentLimit: '-3' }],
            ['recentLimit', { recentLimit: 'many' }],
            ['recentLimit', { recentLimit: '1e1' }],
        ])('%s: %j', (name, input) => {
            const errors = errorsOf(input);

            expect(Object.keys(errors)).toEqual([name]);
            expect(errors[name]).toEqual(expect.any(String));
        });

        it('rejects a parameter given twice, which Next.js delivers as a list', () => {
            expect(Object.keys(errorsOf({ mode: ['topic', 'exam'] }))).toEqual(['mode']);
            expect(Object.keys(errorsOf({ from: ['2026-12-01', '2026-12-02'] }))).toEqual(['from']);
        });

        it('reports every invalid filter at once, so a form can mark them all', () => {
            expect(Object.keys(errorsOf({ mode: 'x', from: 'y', recentLimit: '99' })).toSorted()).toEqual([
                'from',
                'mode',
                'recentLimit',
            ]);
        });
    });

    describe('a start after the end', () => {
        it('is invalid, and the end is the filter named', () => {
            const errors = errorsOf({ from: '2026-12-25', to: '2026-12-24' });

            expect(Object.keys(errors)).toEqual(['to']);
            expect(errors.to).toMatch(/before/i);
        });

        it('is not reported on top of a date that is already invalid', () => {
            expect(Object.keys(errorsOf({ from: '2026-02-30', to: '2026-01-01' }))).toEqual(['from']);
        });
    });

    it('is not satisfied by something that is not an object', () => {
        expect(parseProgress(null).ok).toBe(false);
        expect(parseProgress('mode=exam').ok).toBe(false);
    });
});

describe('recommendation options', () => {
    const parse = (input: unknown): Parsed<RecommendationOptions> => parseFilters(recommendationOptionsSchema, input);

    it('default to 5 topics of at least 3 answers, over every mode', () => {
        expect(parse({})).toEqual({ ok: true, value: { limit: 5, minAnswered: 3 } });
    });

    it('accept the ends of every range', () => {
        expect(parse({ limit: 1, minAnswered: 1 }).ok).toBe(true);
        expect(parse({ limit: 20, minAnswered: 100, mode: 'mixed' })).toEqual({
            ok: true,
            value: { limit: 20, minAnswered: 100, mode: 'mixed' },
        });
    });

    it.each([
        ['limit', { limit: 0 }],
        ['limit', { limit: 21 }],
        ['limit', { limit: 2.5 }],
        ['limit', { limit: '5' }],
        ['minAnswered', { minAnswered: 0 }],
        ['minAnswered', { minAnswered: 101 }],
        ['mode', { mode: 'daily' }],
    ])('names %s when it is invalid: %j', (name, input) => {
        const parsed = parse(input);

        expect(parsed.ok).toBe(false);
        expect(parsed.ok ? [] : Object.keys(parsed.errors)).toEqual([name]);
    });
});

describe('requireValid', () => {
    it('returns what was parsed', () => {
        expect(requireValid(parseProgress({ mode: 'topic' }))).toEqual({ mode: 'topic', recentLimit: 10 });
    });

    it('throws an invalid-input error that names the filters, never results for the rest', () => {
        const act = (): unknown => requireValid(parseProgress({ mode: 'daily', recentLimit: '0' }));

        expect(act).toThrow(InvalidFilterError);
        try {
            act();
        } catch (error) {
            expect(error).toMatchObject({ code: 'invalid', fields: { mode: aMessage } });
            expect(error).toHaveProperty('fields.recentLimit');
            expect(error).toHaveProperty('message', expect.stringContaining('mode'));
        }
    });
});
