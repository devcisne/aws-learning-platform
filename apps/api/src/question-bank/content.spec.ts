import { describe, expect, it } from 'vitest';
import { DVA_C02_TOPIC_SLUGS } from '../seeds/dva-c02.seed';
import { loadQuestionBankContent } from './load-content';
import { validateBank } from './validate';

// Guards the committed bank: any question that breaks the exam format or cites something
// unknown fails the regular test run.
describe('committed DVA-C02 question bank', () => {
    const content = loadQuestionBankContent();

    it('has questions', () => {
        expect(content.questions.length).toBeGreaterThan(0);
    });

    it('passes every validation rule', () => {
        expect(validateBank({ ...content, topicSlugs: DVA_C02_TOPIC_SLUGS })).toEqual([]);
    });

    it('cites only sources that have been fetched', () => {
        const unfetched = content.sources.filter((source) => !content.lock[source.id]).map((source) => source.id);

        expect(unfetched).toEqual([]);
    });
});
