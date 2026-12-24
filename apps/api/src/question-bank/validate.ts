import { QuestionBankContent, QuestionSeed } from './types';

export type ValidationRule =
    | 'format'
    | 'duplicate-key'
    | 'key-format'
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
    | 'invalid-question-type'
    | 'invalid-difficulty';

export type ValidationError = {
    key: string;
    rule: ValidationRule;
    detail: string;
};

export type ValidationInput = QuestionBankContent & {
    topicSlugs: string[];
};

const KEY_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const QUESTION_TYPES = ['single', 'multi'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

// Real exam format (DVA-C02 exam guide): multiple choice has 1 correct of 4; multiple response
// has 2+ correct. The bank fixes multiple response at 5 options.
const formatError = (question: QuestionSeed): string | null => {
    const correct = question.options.filter((option) => option.isCorrect).length;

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
const selectCountError = (question: QuestionSeed): string | null => {
    const prompt = question.prompt ?? '';

    if (question.questionType === 'single') {
        const label = ANY_SELECT_LABEL.exec(prompt);
        return label ? `single prompt must not contain a select label (found "${label[0]}")` : null;
    }

    const correct = question.options.filter((option) => option.isCorrect).length;
    const word = SELECT_WORDS[correct];
    if (!word) return null;

    const expected = `(Select ${word}.)`;
    const actual = TRAILING_SELECT_LABEL.exec(prompt)?.[0].trim() ?? 'none at the end of the prompt';
    return actual === expected ? null : `expected prompt to end with "${expected}" for ${correct} correct options, found ${actual}`;
};

const isBlank = (value: string | undefined): boolean => !value || value.trim().length === 0;

export const validateBank = ({ blueprint, sources, lock, questions, topicSlugs }: ValidationInput): ValidationError[] => {
    const errors: ValidationError[] = [];
    const taskStatements = new Set(blueprint.domains.flatMap((domain) => domain.taskStatements.map((task) => task.id)));
    const sourceIds = new Set(sources.map((source) => source.id));
    const topics = new Set(topicSlugs);
    const seenKeys = new Set<string>();

    for (const question of questions) {
        const fail = (rule: ValidationRule, detail: string): void => {
            errors.push({ key: question.key, rule, detail });
        };

        if (seenKeys.has(question.key)) fail('duplicate-key', `key "${question.key}" is used more than once`);
        seenKeys.add(question.key);
        if (!KEY_FORMAT.test(question.key)) fail('key-format', `key "${question.key}" must be lowercase kebab-case`);

        if (!QUESTION_TYPES.includes(question.questionType)) {
            fail('invalid-question-type', `"${question.questionType}" is not one of ${QUESTION_TYPES.join(', ')}`);
        } else {
            const format = formatError(question);
            if (format) fail('format', format);
            else {
                const selectCount = selectCountError(question);
                if (selectCount) fail('select-count', selectCount);
            }
        }
        if (!DIFFICULTIES.includes(question.difficulty)) {
            fail('invalid-difficulty', `"${question.difficulty}" is not one of ${DIFFICULTIES.join(', ')}`);
        }

        if (!topics.has(question.topicSlug)) fail('unknown-topic', `topic "${question.topicSlug}" is not in the study structure`);
        if (!taskStatements.has(question.taskStatement)) {
            fail('unknown-task-statement', `task statement "${question.taskStatement}" is not in the blueprint`);
        }

        if (isBlank(question.prompt)) fail('empty-prompt', 'prompt is empty');
        if (isBlank(question.explanation)) fail('empty-explanation', 'explanation is empty');
        if (!question.tags?.length) fail('empty-tags', 'at least one tag is required');

        const optionTexts = question.options.map((option) => option.content.trim().toLowerCase());
        if (new Set(optionTexts).size !== optionTexts.length) fail('duplicate-option', 'two options have the same text');

        if (!question.sources?.length) fail('missing-citation', 'at least one source citation is required');
        for (const citation of question.sources ?? []) {
            if (!sourceIds.has(citation.sourceId)) {
                fail('unknown-source', `source "${citation.sourceId}" is not in sources.json`);
            } else if (!lock[citation.sourceId]?.sections[citation.anchor]) {
                fail('unknown-anchor', `${citation.sourceId}#${citation.anchor} is not in sources.lock.json`);
            }
        }
    }

    return errors;
};
