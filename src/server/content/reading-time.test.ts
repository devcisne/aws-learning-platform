import { describe, expect, it } from 'vitest';
import { readingMinutesOf } from './reading-time';

const words = (count: number): string => Array.from({ length: count }, () => 'word').join(' ');

describe('reading time', () => {
    it('takes about 200 words a minute, rounded up', () => {
        expect(readingMinutesOf(words(200))).toBe(1);
        expect(readingMinutesOf(words(201))).toBe(2);
        expect(readingMinutesOf(words(1400))).toBe(7);
    });

    it('is never less than a minute', () => {
        expect(readingMinutesOf('')).toBe(1);
    });

    it('does not count Markdown punctuation as words', () => {
        expect(readingMinutesOf(`${words(200)}\n\n## | --- | - *`)).toBe(1);
    });
});
