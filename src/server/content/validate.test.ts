import { describe, expect, it } from 'vitest';
import { baseContent, multi, multiOptions, single } from './fixtures';
import type { ContentFiles, Question } from './schemas';
import { validateContent } from './validate';

const run = (questions: Question[], change: (content: ContentFiles) => void = () => undefined) => {
    const content = { ...baseContent(), questions };
    change(content);
    return validateContent(content);
};

const rules = (questions: Question[]) => run(questions).map((error) => error.rule);

describe('validateContent', () => {
    it('accepts valid content', () => {
        expect(run([single(), multi()])).toEqual([]);
    });

    describe('question rules', () => {
        it.each([
            ['single with 5 options', single({ options: multiOptions(1) })],
            [
                'single with two correct',
                single({ options: single().options.map((option, index) => ({ ...option, isCorrect: index < 2 })) }),
            ],
            ['multi with one correct', multi({ options: multiOptions(1) })],
            ['multi with 4 options', multi({ options: multiOptions(2).slice(0, 4) })],
        ])('rejects a format violation: %s', (_label, question) => {
            const errors = run([question]);

            expect(errors).toHaveLength(1);
            expect(errors[0]).toMatchObject({ subject: question.key, rule: 'format' });
        });

        it('rejects a duplicate key', () => {
            expect(rules([single(), single()])).toEqual(['duplicate-key']);
        });

        it('rejects a malformed key', () => {
            expect(rules([single({ key: 'Lambda Question 1' })])).toEqual(['key-format']);
        });

        it('rejects an unknown topic and task statement', () => {
            expect(rules([single({ topicSlug: 'nope', taskStatement: '9.9' })]).sort()).toEqual([
                'unknown-task-statement',
                'unknown-topic',
            ]);
        });

        it('rejects a question without citations', () => {
            expect(rules([single({ sources: [] })])).toEqual(['missing-citation']);
        });

        it('rejects a citation of an unlisted source', () => {
            const errors = run([single({ sources: [{ sourceId: 'ghost', anchor: 'x', sha256: 'y' }] })]);

            expect(errors).toMatchObject([{ rule: 'unknown-source' }]);
            expect(errors[0]?.detail).toContain('ghost');
        });

        it('rejects a citation of an anchor missing from the lock file', () => {
            const errors = run([single({ sources: [{ sourceId: 'lambda-runtime', anchor: 'nowhere', sha256: 'y' }] })]);

            expect(errors).toMatchObject([{ rule: 'unknown-anchor' }]);
            expect(errors[0]?.detail).toContain('lambda-runtime#nowhere');
        });

        it('rejects empty prompt, explanation, and tags', () => {
            expect(rules([single({ prompt: ' ', explanation: '', tags: [] })]).sort()).toEqual([
                'empty-explanation',
                'empty-prompt',
                'empty-tags',
            ]);
        });

        it('rejects duplicate option text within a question', () => {
            const options = single().options.map((option, index) =>
                index === 3 ? { ...option, content: 'Larger memory' } : option,
            );

            expect(rules([single({ options })])).toEqual(['duplicate-option']);
        });

        describe('select-count label', () => {
            const multiWith = (prompt: string, correct: number) => multi({ prompt, options: multiOptions(correct) });

            it('accepts matching labels for TWO, THREE and FOUR', () => {
                expect(run([multiWith('Which? (Select TWO.)', 2)])).toEqual([]);
                expect(run([multiWith('Which? (Select THREE.)', 3)])).toEqual([]);
                expect(run([multiWith('Which? (Select FOUR.)', 4)])).toEqual([]);
            });

            it('rejects a multi prompt without a label, stating expected and actual', () => {
                const errors = run([multiWith('Which actions help?', 2)]);

                expect(errors).toEqual([expect.objectContaining({ subject: 'lambda-multi', rule: 'select-count' })]);
                expect(errors[0]?.detail).toContain('(Select TWO.)');
                expect(errors[0]?.detail).toContain('none');
            });

            it('rejects a label that does not match the number of correct options', () => {
                const errors = run([multiWith('Which? (Select TWO.)', 3)]);

                expect(errors).toEqual([expect.objectContaining({ rule: 'select-count' })]);
                expect(errors[0]?.detail).toContain('(Select THREE.)');
                expect(errors[0]?.detail).toContain('(Select TWO.)');
            });

            it('rejects a label that is not at the end of the prompt', () => {
                expect(rules([multiWith('Which? (Select TWO.) Be careful.', 2)])).toEqual(['select-count']);
            });

            it('rejects a select label on a single question', () => {
                const errors = run([single({ prompt: 'Which one? (Select ONE.)' })]);

                expect(errors).toEqual([expect.objectContaining({ rule: 'select-count' })]);
                expect(errors[0]?.detail).toContain('single');
            });

            it('reports all-correct as a format error, not a select-count error', () => {
                const errors = run([multiWith('Which? (Select FIVE.)', 5)]);

                expect(errors).toEqual([expect.objectContaining({ rule: 'format' })]);
            });
        });
    });

    describe('option ids', () => {
        it('rejects two options of a question sharing an id', () => {
            const options = single().options.map((option, index) => (index === 3 ? { ...option, id: 'a' } : option));

            const errors = run([single({ options })]);

            expect(errors).toMatchObject([{ subject: 'lambda-provisioned-concurrency', rule: 'duplicate-option-id' }]);
            expect(errors[0]?.detail).toContain('"a"');
        });

        it('accepts the same id in different questions', () => {
            expect(run([single(), multi()])).toEqual([]);
        });

        it('accepts reordered options, because ids identify them', () => {
            const reordered = single({ options: single().options.toReversed() });

            expect(run([reordered])).toEqual([]);
        });
    });

    describe('study structure', () => {
        const twoDomains = (content: ContentFiles): void => {
            content.blueprint.domains.push({
                slug: 'security',
                title: 'Security',
                weightPercent: 26,
                sortOrder: 2,
                taskStatements: [],
            });
        };

        const secondTopic = (domainSlug: string, topicSlug: string): ((content: ContentFiles) => void) => {
            return (content) => {
                twoDomains(content);
                content.structure.domains.push({
                    slug: 'security',
                    description: 'Security.',
                    topics: [],
                });
                const domain = content.structure.domains.find((candidate) => candidate.slug === domainSlug);
                domain?.topics.push({ slug: topicSlug, title: 'Another', description: 'Another.', lessons: [] });
            };
        };

        it('rejects a topic slug used in two domains, naming the slug', () => {
            const errors = run([], secondTopic('security', 'lambda-fundamentals'));

            expect(errors).toMatchObject([{ subject: 'lambda-fundamentals', rule: 'duplicate-topic-slug' }]);
            expect(errors[0]?.detail).toContain('security');
        });

        it('rejects a topic slug used twice in one domain', () => {
            expect(
                run([], secondTopic('development-with-aws-services', 'lambda-fundamentals')).map((e) => e.rule),
            ).toEqual(['duplicate-topic-slug']);
        });

        it('accepts the same lesson slug in different topics', () => {
            const errors = run([], (content) => {
                const topic = content.structure.domains[0]?.topics[0];
                if (!topic) throw new Error('fixture has a topic');
                content.structure.domains[0]?.topics.push({
                    ...topic,
                    slug: 'other-topic',
                });
                content.lessonBodies['other-topic/lambda-execution-model'] = 'Same slug, other topic.\n';
            });

            expect(errors).toEqual([]);
        });

        it('rejects a lesson slug used twice in a topic', () => {
            const errors = run([], (content) => {
                const lesson = content.structure.domains[0]?.topics[0]?.lessons[0];
                if (!lesson) throw new Error('fixture has a lesson');
                content.structure.domains[0]?.topics[0]?.lessons.push({ ...lesson });
            });

            expect(errors).toEqual([
                expect.objectContaining({
                    subject: 'lambda-fundamentals/lambda-execution-model',
                    rule: 'duplicate-lesson-slug',
                }),
            ]);
        });

        it('rejects a structure domain that is not in the blueprint', () => {
            const errors = run([], (content) => {
                content.structure.domains.push({ slug: 'made-up', description: 'Nope.', topics: [] });
            });

            expect(errors).toEqual([expect.objectContaining({ subject: 'made-up', rule: 'unknown-domain' })]);
        });

        it('rejects a domain that appears twice in the structure', () => {
            const errors = run([], (content) => {
                const domain = content.structure.domains[0];
                if (!domain) throw new Error('fixture has a domain');
                content.structure.domains.push({ ...domain, topics: [] });
            });

            expect(errors).toEqual([
                expect.objectContaining({ subject: 'development-with-aws-services', rule: 'duplicate-domain-slug' }),
            ]);
        });

        it('rejects a lesson in the structure without a Markdown file', () => {
            const errors = run([], (content) => {
                content.lessonBodies = {};
            });

            expect(errors).toMatchObject([
                { subject: 'lambda-fundamentals/lambda-execution-model', rule: 'missing-lesson-file' },
            ]);
            expect(errors[0]?.detail).toContain('lessons/lambda-fundamentals/lambda-execution-model.md');
        });

        // Pages compare a slug with the address as it arrives, undecoded, so a slug that is not plain kebab-case
        // (spaces, capitals, accents) could never be reached.
        describe('slug format', () => {
            const slugErrors = (change: (content: ContentFiles) => void) =>
                run([], change).filter((error) => error.rule === 'slug-format');

            it('accepts the slugs of the fixture', () => {
                expect(slugErrors(() => undefined)).toEqual([]);
            });

            it('rejects a domain slug in the blueprint and in the structure, each naming its file', () => {
                const errors = slugErrors((content) => {
                    for (const domain of [...content.blueprint.domains, ...content.structure.domains]) {
                        domain.slug = 'Development with AWS';
                    }
                });

                expect(errors.map((error) => error.subject)).toEqual(['Development with AWS', 'Development with AWS']);
                expect(errors.map((error) => error.detail)).toEqual([
                    expect.stringContaining('blueprint.json'),
                    expect.stringContaining('structure.json'),
                ]);
            });

            it('rejects a topic slug', () => {
                const errors = slugErrors((content) => {
                    const topic = content.structure.domains[0]?.topics[0];
                    if (!topic) throw new Error('fixture has a topic');
                    content.lessonBodies = { 'Lambda_Basics/lambda-execution-model': 'Lesson.\n' };
                    topic.slug = 'Lambda_Basics';
                });

                expect(errors).toMatchObject([{ subject: 'Lambda_Basics', rule: 'slug-format' }]);
                expect(errors[0]?.detail).toContain('topic');
            });

            it('rejects a lesson slug', () => {
                const errors = slugErrors((content) => {
                    const lesson = content.structure.domains[0]?.topics[0]?.lessons[0];
                    if (!lesson) throw new Error('fixture has a lesson');
                    content.lessonBodies = { 'lambda-fundamentals/Execution Model': 'Lesson.\n' };
                    lesson.slug = 'Execution Model';
                });

                expect(errors).toMatchObject([{ subject: 'lambda-fundamentals/Execution Model', rule: 'slug-format' }]);
                expect(errors[0]?.detail).toContain('lesson');
            });

            it.each(['-leading', 'trailing-', 'double--dash', 'ünïcode', 'with space', ''])('rejects %j', (slug) => {
                const errors = slugErrors((content) => {
                    const domain = content.structure.domains[0];
                    if (domain) domain.slug = slug;
                });

                expect(errors).toHaveLength(1);
            });
        });

        it('rejects a Markdown file no lesson refers to', () => {
            const errors = run([], (content) => {
                content.lessonBodies['lambda-fundamentals/forgotten'] = 'Forgotten.\n';
            });

            expect(errors).toEqual([
                expect.objectContaining({ subject: 'lambda-fundamentals/forgotten', rule: 'orphan-lesson-file' }),
            ]);
        });
    });

    describe('lesson heading rules', () => {
        const LESSON = 'lambda-fundamentals/lambda-execution-model';
        const lessonErrors = (body: string) =>
            run([], (content) => {
                content.lessonBodies[LESSON] = body;
            });

        it('rejects a level-1 heading, which repeats the title the page shows', () => {
            expect(lessonErrors('# Lambda execution model\n\nText.\n')).toEqual([
                expect.objectContaining({ subject: LESSON, rule: 'lesson-heading-level' }),
            ]);
        });

        it('rejects an underlined level-1 heading', () => {
            expect(lessonErrors('Lambda execution model\n======================\n\nText.\n')).toEqual([
                expect.objectContaining({ subject: LESSON, rule: 'lesson-heading-level' }),
            ]);
        });

        it('does not take a # line inside a code block for a heading', () => {
            expect(lessonErrors('Text.\n\n```bash\n# install\nnpm i\n```\n\n~~~\n# also code\n~~~\n')).toEqual([]);
        });

        it('rejects a heading that skips a level', () => {
            expect(lessonErrors('## Part\n\n#### Detail\n')).toEqual([
                expect.objectContaining({ subject: LESSON, rule: 'lesson-heading-level' }),
            ]);
        });

        it('accepts headings that go one level down at a time', () => {
            expect(lessonErrors('## Part\n\n### Detail\n\n## Next part\n')).toEqual([]);
        });
    });
});
