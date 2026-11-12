import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
    cookies: () => {
        throw new Error('content-api must not read cookies');
    },
}));

describe('content-api', () => {
    // Per-user fetchers here once forwarded the browser's refresh cookie from server renders,
    // rotating it server-side and signing the user out. Only public content belongs in this module.
    it('exports only public content helpers', async () => {
        const contentApi = await import('./content-api');

        expect(Object.keys(contentApi).sort()).toEqual(['fetchExamDomains', 'fetchTopicLessons']);
    });
});
