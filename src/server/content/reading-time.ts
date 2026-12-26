const WORDS_PER_MINUTE = 200;

// Markdown marks such as `##` or `|` standing alone are not words: a word has a letter or a digit.
const WORD = /[\p{L}\p{N}]/u;

export const readingMinutesOf = (body: string): number => {
    const words = body.split(/\s+/).filter((token) => WORD.test(token)).length;
    return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
};
