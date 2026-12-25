import { headingProblemOf } from './lesson-headings';
import type { ContentFiles, Question } from './schemas';

export type ValidationRule =
    | 'schema'
    | 'format'
    | 'duplicate-key'
    | 'key-format'
    | 'slug-format'
    | 'unknown-topic'
    | 'unknown-task-statement'
    | 'missing-citation'
    | 'unknown-source'
    | 'unknown-anchor'
    | 'empty-prompt'
    | 'empty-explanation'
    | 'empty-tags'
    | 'select-count'
    | 'duplicate-option'
    | 'duplicate-option-id'
    | 'duplicate-domain-slug'
    | 'unknown-domain'
    | 'duplicate-topic-slug'
    | 'duplicate-lesson-slug'
    | 'missing-lesson-file'
    | 'orphan-lesson-file'
    | 'lesson-heading-level'
    | 'invalid-question-type'
    | 'invalid-difficulty';

// `subject` is the question key for question rules, and the slug or file the rule is about otherwise.
export type ValidationError = {
    subject: string;
    rule: ValidationRule;
    detail: string;
};

// For question keys and for slugs: both end up in addresses and are compared with them as they arrive.
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const correctCount = (question: Question): number => question.options.filter((option) => option.isCorrect).length;

// Real exam format (DVA-C02 exam guide): multiple choice has 1 correct of 4; multiple response
// has 2+ correct. The bank fixes multiple response at 5 options.
const formatError = (question: Question): string | null => {
    const correct = correctCount(question);

    if (question.questionType === 'single' && (question.options.length !== 4 || correct !== 1)) {
        return `single needs 4 options with exactly 1 correct (has ${question.options.length} options, ${correct} correct)`;
    }
    if (question.questionType === 'multi' && (question.options.length !== 5 || correct < 2)) {
        return `multi needs 5 options with at least 2 correct (has ${question.options.length} options, ${correct} correct)`;
    }
    if (question.questionType === 'multi' && correct >= question.options.length) {
        return `multi cannot have every option correct (${correct} of ${question.options.length})`;
    }
    return null;
};

const SELECT_WORDS: Record<number, string> = { 2: 'TWO', 3: 'THREE', 4: 'FOUR' };
const ANY_SELECT_LABEL = /\(\s*select\b[^)]*\)/i;
const TRAILING_SELECT_LABEL = /\(Select ([A-Z]+)\.\)\s*$/;

// Multi prompts must end with "(Select TWO.)" etc. matching the correct count; single prompts carry no label.
// Skipped when the format is already wrong, so one mistake is reported once.
const selectCountError = (question: Question): string | null => {
    if (question.questionType === 'single') {
        const label = ANY_SELECT_LABEL.exec(question.prompt);
        return label ? `single prompt must not contain a select label (found "${label[0]}")` : null;
    }

    const correct = correctCount(question);
    const word = SELECT_WORDS[correct];
    if (!word) return null;

    const expected = `(Select ${word}.)`;
    const actual = TRAILING_SELECT_LABEL.exec(question.prompt)?.[0].trim() ?? 'none at the end of the prompt';
    return actual === expected
        ? null
        : `expected prompt to end with "${expected}" for ${correct} correct options, found ${actual}`;
};

const isBlank = (value: string): boolean => value.trim().length === 0;

const validateQuestions = ({ blueprint, structure, sources, lock, questions }: ContentFiles): ValidationError[] => {
    const errors: ValidationError[] = [];
    const taskStatements = new Set(blueprint.domains.flatMap((domain) => domain.taskStatements.map((task) => task.id)));
    const sourceIds = new Set(sources.map((source) => source.id));
    const topics = new Set(structure.domains.flatMap((domain) => domain.topics.map((topic) => topic.slug)));
    const seenKeys = new Set<string>();

    for (const question of questions) {
        const fail = (rule: ValidationRule, detail: string): void => {
            errors.push({ subject: question.key, rule, detail });
        };

        if (seenKeys.has(question.key)) fail('duplicate-key', `key "${question.key}" is used more than once`);
        seenKeys.add(question.key);
        if (!KEBAB_CASE.test(question.key)) fail('key-format', `key "${question.key}" must be lowercase kebab-case`);

        const format = formatError(question);
        if (format) fail('format', format);
        else {
            const selectCount = selectCountError(question);
            if (selectCount) fail('select-count', selectCount);
        }

        if (!topics.has(question.topicSlug)) {
            fail('unknown-topic', `topic "${question.topicSlug}" is not in the study structure`);
        }
        if (!taskStatements.has(question.taskStatement)) {
            fail('unknown-task-statement', `task statement "${question.taskStatement}" is not in the blueprint`);
        }

        if (isBlank(question.prompt)) fail('empty-prompt', 'prompt is empty');
        if (isBlank(question.explanation)) fail('empty-explanation', 'explanation is empty');
        if (question.tags.length === 0) fail('empty-tags', 'at least one tag is required');

        const optionTexts = question.options.map((option) => option.content.trim().toLowerCase());
        if (new Set(optionTexts).size !== optionTexts.length)
            fail('duplicate-option', 'two options have the same text');

        const seenOptionIds = new Set<string>();
        for (const option of question.options) {
            if (seenOptionIds.has(option.id)) fail('duplicate-option-id', `option id "${option.id}" is used twice`);
            seenOptionIds.add(option.id);
        }

        if (question.sources.length === 0) fail('missing-citation', 'at least one source citation is required');
        for (const citation of question.sources) {
            if (!sourceIds.has(citation.sourceId)) {
                fail('unknown-source', `source "${citation.sourceId}" is not in sources.json`);
            } else if (!lock[citation.sourceId]?.sections[citation.anchor]) {
                fail('unknown-anchor', `${citation.sourceId}#${citation.anchor} is not in sources.lock.json`);
            }
        }
    }

    return errors;
};

const lessonFilePath = (lessonId: string): string => `lessons/${lessonId}.md`;

// Pages compare a slug with the address as it arrives, undecoded, so a slug must survive the trip through a URL
// unchanged: kebab-case, like question keys.
const slugFormatErrors = (
    entries: readonly { kind: string; slug: string; subject: string; file: string }[],
): ValidationError[] =>
    entries
        .filter(({ slug }) => !KEBAB_CASE.test(slug))
        .map(({ kind, slug, subject, file }) => ({
            subject,
            rule: 'slug-format',
            detail: `${kind} slug "${slug}" in ${file} must be lowercase kebab-case`,
        }));

// Topic slugs are unique across the exam and lesson slugs per topic, because URLs and attempts refer to them.
const validateStructure = ({ blueprint, structure, lessonBodies }: ContentFiles): ValidationError[] => {
    const errors: ValidationError[] = slugFormatErrors([
        ...blueprint.domains.map(({ slug }) => ({ kind: 'domain', slug, subject: slug, file: 'blueprint.json' })),
        ...structure.domains.flatMap((domain) => [
            { kind: 'domain', slug: domain.slug, subject: domain.slug, file: 'structure.json' },
            ...domain.topics.flatMap((topic) => [
                { kind: 'topic', slug: topic.slug, subject: topic.slug, file: 'structure.json' },
                ...topic.lessons.map((lesson) => ({
                    kind: 'lesson',
                    slug: lesson.slug,
                    subject: `${topic.slug}/${lesson.slug}`,
                    file: 'structure.json',
                })),
            ]),
        ]),
    ]);
    const blueprintDomains = new Set(blueprint.domains.map((domain) => domain.slug));
    const seenDomains = new Set<string>();
    const domainOfTopic = new Map<string, string>();
    const referencedLessons = new Set<string>();

    for (const domain of structure.domains) {
        if (seenDomains.has(domain.slug)) {
            errors.push({
                subject: domain.slug,
                rule: 'duplicate-domain-slug',
                detail: `domain "${domain.slug}" appears more than once in structure.json`,
            });
        }
        seenDomains.add(domain.slug);
        if (!blueprintDomains.has(domain.slug)) {
            errors.push({
                subject: domain.slug,
                rule: 'unknown-domain',
                detail: `domain "${domain.slug}" is not in blueprint.json`,
            });
        }

        for (const topic of domain.topics) {
            const firstDomain = domainOfTopic.get(topic.slug);
            if (firstDomain !== undefined) {
                errors.push({
                    subject: topic.slug,
                    rule: 'duplicate-topic-slug',
                    detail: `topic "${topic.slug}" is in domain "${firstDomain}" and again in domain "${domain.slug}"`,
                });
            }
            domainOfTopic.set(topic.slug, firstDomain ?? domain.slug);

            const seenLessons = new Set<string>();
            for (const lesson of topic.lessons) {
                const lessonId = `${topic.slug}/${lesson.slug}`;
                if (seenLessons.has(lesson.slug)) {
                    errors.push({
                        subject: lessonId,
                        rule: 'duplicate-lesson-slug',
                        detail: `lesson "${lesson.slug}" appears more than once in topic "${topic.slug}"`,
                    });
                }
                seenLessons.add(lesson.slug);
                referencedLessons.add(lessonId);

                if (!Object.hasOwn(lessonBodies, lessonId)) {
                    errors.push({
                        subject: lessonId,
                        rule: 'missing-lesson-file',
                        detail: `${lessonFilePath(lessonId)} does not exist`,
                    });
                }
            }
        }
    }

    for (const [lessonId, body] of Object.entries(lessonBodies)) {
        if (!referencedLessons.has(lessonId)) {
            errors.push({
                subject: lessonId,
                rule: 'orphan-lesson-file',
                detail: `${lessonFilePath(lessonId)} is not listed in structure.json`,
            });
        }
        const headingProblem = headingProblemOf(body);
        if (headingProblem) {
            errors.push({
                subject: lessonId,
                rule: 'lesson-heading-level',
                detail: `${lessonFilePath(lessonId)}: ${headingProblem}`,
            });
        }
    }

    return errors;
};

export const validateContent = (content: ContentFiles): ValidationError[] => [
    ...validateStructure(content),
    ...validateQuestions(content),
];
