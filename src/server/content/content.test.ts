import { describe, expect, it } from 'vitest';
import { checkContent, readContentFiles } from './load-content';

// Guards the committed content: any question or lesson that breaks a rule fails the regular test run.
describe('committed DVA-C03 content', () => {
    const check = checkContent(readContentFiles());

    it('passes every validation rule', () => {
        expect(check.valid ? [] : check.errors).toEqual([]);
    });

    it('has questions, and cites only sources that have been fetched', () => {
        if (!check.valid) throw new Error('content is invalid');
        const { questions, sources, lock } = check.content;

        expect(questions.length).toBeGreaterThan(0);
        expect(sources.filter((source) => !lock[source.id]).map((source) => source.id)).toEqual([]);
    });
});
