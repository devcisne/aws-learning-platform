import { describe, expect, it } from 'vitest';
import { topicChoices } from './topic-choices';
import { catalogOf } from './test-support';

describe('topicChoices', () => {
    it('lists every topic in blueprint order with its domain, and says which have questions', () => {
        const choices = topicChoices(catalogOf([2, 0, 1, 0]));

        expect(choices).toEqual([
            { slug: 'development-topic', title: 'Development topic', domainTitle: 'Development', hasQuestions: true },
            { slug: 'security-topic', title: 'Security topic', domainTitle: 'Security', hasQuestions: false },
            { slug: 'deployment-topic', title: 'Deployment topic', domainTitle: 'Deployment', hasQuestions: true },
            {
                slug: 'troubleshooting-topic',
                title: 'Troubleshooting topic',
                domainTitle: 'Troubleshooting',
                hasQuestions: false,
            },
        ]);
    });

    it('has the fields of the contract and nothing of the questions themselves', () => {
        const [choice] = topicChoices(catalogOf([1, 0, 0, 0]));

        expect(Object.keys(choice ?? {}).toSorted()).toEqual(['domainTitle', 'hasQuestions', 'slug', 'title']);
    });
});
