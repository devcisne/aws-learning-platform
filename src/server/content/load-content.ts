import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import {
    blueprintSchema,
    lessonsLockSchema,
    questionSchema,
    sourcesLockSchema,
    sourcesSchema,
    structureSchema,
    type ContentFiles,
    type LessonsLock,
    type Question,
} from './schemas';
import { validateContent, type ValidationError, type ValidationRule } from './validate';

// Content is read relative to the project directory, so a deployment must ship `content/` next to the app.
export const contentRoot = (): string => resolve(process.cwd(), 'content');
export const contentDirectory = (): string => join(contentRoot(), 'dva-c03');

// Relative paths (always with "/") of the files that make up the content, mapped to their text.
export type ContentFileTexts = Readonly<Record<string, string>>;

const CONTENT_FILE =
    /^(blueprint|structure|sources|sources\.lock|lessons\.lock)\.json$|^questions\/[^/]+\.json$|^lessons\/.+\.md$/;

// The content directory is data read at runtime, never bundled, so the bundler is told not to trace it
// (otherwise it warns that the whole project is included in the server output).
export const readContentFiles = (contentDir: string = contentDirectory()): ContentFileTexts =>
    Object.fromEntries(
        readdirSync(/* turbopackIgnore: true */ contentDir, { recursive: true, encoding: 'utf8' })
            .filter((path) => CONTENT_FILE.test(path))
            .map((path) => [path, readFileSync(join(/* turbopackIgnore: true */ contentDir, path), 'utf8')]),
    );

type Parsed<T> = { ok: true; value: T } | { ok: false; errors: ValidationError[] };

// Enum fields keep the rule names the question bank always reported, rather than a generic schema error.
const RULE_BY_ENUM_FIELD = new Map<PropertyKey, ValidationRule>([
    ['questionType', 'invalid-question-type'],
    ['difficulty', 'invalid-difficulty'],
]);

const issueError = (subject: string, file: string, issue: z.core.$ZodIssue): ValidationError => {
    const [field] = issue.path;
    const enumRule = issue.code === 'invalid_value' && field !== undefined ? RULE_BY_ENUM_FIELD.get(field) : undefined;
    const location = issue.path.length > 0 ? ` ${issue.path.join('.')}` : '';
    return { subject, rule: enumRule ?? 'schema', detail: `${file}${location}: ${issue.message}` };
};

const parseJson = (file: string, text: string): Parsed<unknown> => {
    try {
        return { ok: true, value: JSON.parse(text) as unknown };
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, errors: [{ subject: file, rule: 'schema', detail: `${file}: invalid JSON (${reason})` }] };
    }
};

const parseFile = <Schema extends z.ZodType>(file: string, schema: Schema, text: string): Parsed<z.infer<Schema>> => {
    const json = parseJson(file, text);
    if (!json.ok) return json;
    const result = schema.safeParse(json.value);
    return result.success
        ? { ok: true, value: result.data }
        : { ok: false, errors: result.error.issues.map((issue) => issueError(file, file, issue)) };
};

const questionKeySchema = z.object({ key: z.string() });

// Each question is parsed alone so a problem is reported under the question's key, not an array index.
const parseQuestionFile = (file: string, text: string): Parsed<Question[]> => {
    const list = parseFile(file, z.array(z.unknown()), text);
    if (!list.ok) return list;

    const results = list.value.map((raw, index): Parsed<Question> => {
        const result = questionSchema.safeParse(raw);
        if (result.success) return { ok: true, value: result.data };
        const key = questionKeySchema.safeParse(raw);
        const subject = key.success ? key.data.key : `${file}[${index}]`;
        return { ok: false, errors: result.error.issues.map((issue) => issueError(subject, file, issue)) };
    });

    const errors = results.flatMap((result) => (result.ok ? [] : result.errors));
    return errors.length > 0
        ? { ok: false, errors }
        : { ok: true, value: results.flatMap((r) => (r.ok ? [r.value] : [])) };
};

const missing = (file: string): ValidationError => ({ subject: file, rule: 'schema', detail: `${file} is missing` });

// Optional files fall back to empty, so a bank with no sources reports its questions' citations as unknown.
const parseOptionalFile = <Schema extends z.ZodType>(
    files: ContentFileTexts,
    file: string,
    schema: Schema,
    fallback: z.infer<Schema>,
): Parsed<z.infer<Schema>> => {
    const text = files[file];
    return text === undefined ? { ok: true, value: fallback } : parseFile(file, schema, text);
};

const parseRequiredFile = <Schema extends z.ZodType>(
    files: ContentFileTexts,
    file: string,
    schema: Schema,
): Parsed<z.infer<Schema>> => {
    const text = files[file];
    return text === undefined ? { ok: false, errors: [missing(file)] } : parseFile(file, schema, text);
};

const LESSON_PATH = /^lessons\/(.+)\.md$/;

// Lesson bodies are keyed "<topic-slug>/<lesson-slug>", the same way validation refers to them.
const lessonBodiesOf = (files: ContentFileTexts): Record<string, string> =>
    Object.fromEntries(
        Object.entries(files).flatMap(([path, text]) => {
            const id = LESSON_PATH.exec(path)?.[1];
            return id === undefined ? [] : [[id, text]];
        }),
    );

export const parseContent = (files: ContentFileTexts): Parsed<ContentFiles> => {
    const blueprint = parseRequiredFile(files, 'blueprint.json', blueprintSchema);
    const structure = parseRequiredFile(files, 'structure.json', structureSchema);
    const sources = parseOptionalFile(files, 'sources.json', sourcesSchema, []);
    const lock = parseOptionalFile(files, 'sources.lock.json', sourcesLockSchema, {});
    // The bank is the question files' concatenation in file-name order.
    const questionResults = Object.entries(files)
        .filter(([path]) => path.startsWith('questions/'))
        .sort(([left], [right]) => (left < right ? -1 : 1))
        .map(([path, text]) => parseQuestionFile(path, text));

    const failures = [blueprint, structure, sources, lock, ...questionResults].flatMap((result) =>
        result.ok ? [] : result.errors,
    );
    if (!blueprint.ok || !structure.ok || !sources.ok || !lock.ok || failures.length > 0) {
        return { ok: false, errors: failures };
    }

    return {
        ok: true,
        value: {
            blueprint: blueprint.value,
            structure: structure.value,
            sources: sources.value,
            lock: lock.value,
            questions: questionResults.flatMap((result) => (result.ok ? result.value : [])),
            lessonBodies: lessonBodiesOf(files),
        },
    };
};

// Read by the content tools only, so it is not part of the content the app loads and cannot stop it from starting.
export const parseLessonsLock = (files: ContentFileTexts): Parsed<LessonsLock> =>
    parseOptionalFile(files, 'lessons.lock.json', lessonsLockSchema, {});

type ContentCheck =
    | { valid: true; content: ContentFiles }
    // `content` is null when a file could not be parsed, so there is nothing to apply the rules to.
    | { valid: false; errors: ValidationError[]; content: ContentFiles | null };

export const checkContent = (files: ContentFileTexts): ContentCheck => {
    const parsed = parseContent(files);
    if (!parsed.ok) return { valid: false, errors: parsed.errors, content: null };

    const errors = validateContent(parsed.value);
    return errors.length === 0
        ? { valid: true, content: parsed.value }
        : { valid: false, errors, content: parsed.value };
};
