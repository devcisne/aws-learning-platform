import { describe, expect, it } from 'vitest';
import { DomainError } from '../errors';
import { assertSelectionFits, correctOptionIdsOf, isSelectionCorrect } from './scoring';
import { buildSnapshot } from './snapshot';
import { catalogOf, seededRandom } from './test-support';
import { scopeQuestions } from './selection';

// development-0 is a single question and development-1 a multi question with two correct options.
const snapshots = scopeQuestions(catalogOf([2, 0, 0, 0])).map((scoped) => buildSnapshot(scoped, seededRandom(1)));
const [singleQuestion, multiQuestion] = snapshots;
if (!singleQuestion || !multiQuestion) throw new Error('The fixture catalog is missing its questions.');
const multiCorrect = correctOptionIdsOf(multiQuestion);
const multiWrong = multiQuestion.options.filter((option) => !option.isCorrect).map((option) => option.id);

describe('isSelectionCorrect', () => {
    it('is correct when the selected set exactly matches the correct set', () => {
        expect(isSelectionCorrect(multiQuestion, multiCorrect)).toBe(true);
        expect(isSelectionCorrect(multiQuestion, multiCorrect.toReversed())).toBe(true);
        expect(isSelectionCorrect(singleQuestion, correctOptionIdsOf(singleQuestion))).toBe(true);
    });

    it('is incorrect when only some of the correct options are selected', () => {
        expect(isSelectionCorrect(multiQuestion, multiCorrect.slice(0, 1))).toBe(false);
    });

    it('is incorrect when any incorrect option is selected too', () => {
        expect(isSelectionCorrect(multiQuestion, [...multiCorrect, multiWrong[0] as string])).toBe(false);
    });

    it('is incorrect for a wrong single option', () => {
        const wrong = singleQuestion.options.find((option) => !option.isCorrect);

        expect(isSelectionCorrect(singleQuestion, [wrong?.id ?? ''])).toBe(false);
    });
});

describe('assertSelectionFits', () => {
    const refusal = (run: () => void): DomainError | undefined => {
        try {
            run();
        } catch (error) {
            if (error instanceof DomainError) return error;
            throw error;
        }
        return undefined;
    };

    it('accepts one option for a single question and two or more for a multi question', () => {
        expect(refusal(() => assertSelectionFits(singleQuestion, correctOptionIdsOf(singleQuestion)))).toBeUndefined();
        expect(refusal(() => assertSelectionFits(multiQuestion, multiCorrect))).toBeUndefined();
        expect(
            refusal(() =>
                assertSelectionFits(
                    multiQuestion,
                    multiQuestion.options.map((o) => o.id),
                ),
            ),
        ).toBeUndefined();
    });

    it('refuses other than exactly one option for a single question', () => {
        const ids = singleQuestion.options.map((option) => option.id);

        expect(refusal(() => assertSelectionFits(singleQuestion, ids.slice(0, 2)))?.code).toBe('invalid');
        expect(refusal(() => assertSelectionFits(singleQuestion, []))?.code).toBe('invalid');
    });

    it('refuses fewer than two options for a multi question', () => {
        expect(refusal(() => assertSelectionFits(multiQuestion, multiCorrect.slice(0, 1)))?.code).toBe('invalid');
    });

    it('refuses an option that does not belong to the question', () => {
        expect(refusal(() => assertSelectionFits(singleQuestion, ['z']))?.code).toBe('invalid');
    });
});
