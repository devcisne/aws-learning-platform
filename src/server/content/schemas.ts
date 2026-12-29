import { z } from 'zod';

// Schemas check the shape of each content file; the rules in validate.ts check what the values mean.
// Strict objects reject misspelled fields instead of silently dropping them.

// A numbered skill of the exam guide ("1.2.3"); the skills scope what questions may test.
const blueprintSkillSchema = z.strictObject({ id: z.string(), text: z.string() });

const blueprintTaskStatementSchema = z.strictObject({
    id: z.string(),
    text: z.string(),
    skills: z.array(blueprintSkillSchema),
});

const blueprintDomainSchema = z.strictObject({
    slug: z.string(),
    title: z.string(),
    // Whole numbers: the exam's question split is computed with integer arithmetic.
    weightPercent: z.int().min(0),
    sortOrder: z.number(),
    taskStatements: z.array(blueprintTaskStatementSchema),
});

export const blueprintSchema = z.strictObject({
    examCode: z.string(),
    guide: z.strictObject({
        // The guide's page for people. `pages` are the Markdown pages the text was copied from; a hash of each is
        // compared on every fetch so a change is reported per page.
        url: z.string(),
        fetchedAt: z.string(),
        pages: z.array(z.strictObject({ url: z.string(), sha256: z.string() })),
    }),
    domains: z.array(blueprintDomainSchema),
});

export const sourcesSchema = z.array(z.strictObject({ id: z.string(), url: z.string(), title: z.string() }));

// Field order matters: the fetch command writes parsed entries back, and this is the order on disk.
const sourceLockEntrySchema = z.strictObject({
    url: z.string(),
    fetchedAt: z.string(),
    etag: z.string().nullable(),
    lastModified: z.string().nullable(),
    sections: z.record(z.string(), z.string()),
});

export const sourcesLockSchema = z.record(z.string(), sourceLockEntrySchema);

// What each lesson's source pages looked like when it was last reviewed: "<topic>/<lesson>" -> source id -> fingerprint.
export const lessonsLockSchema = z.record(z.string(), z.record(z.string(), z.string()));

const questionCitationSchema = z.strictObject({ sourceId: z.string(), anchor: z.string(), sha256: z.string() });

// Option ids are permanent: attempts refer to them, so reordering or rewording an option must not change one.
const questionOptionSchema = z.strictObject({
    id: z.string().regex(/^[a-z]+$/, 'must be lowercase letters, for example "a"'),
    content: z.string(),
    isCorrect: z.boolean(),
});

const QUESTION_TYPES = ['single', 'multi'] as const;
const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;

export const questionSchema = z.strictObject({
    key: z.string(),
    topicSlug: z.string(),
    taskStatement: z.string(),
    questionType: z.enum(QUESTION_TYPES),
    difficulty: z.enum(DIFFICULTIES),
    prompt: z.string(),
    explanation: z.string(),
    tags: z.array(z.string()),
    options: z.array(questionOptionSchema),
    sources: z.array(questionCitationSchema),
});

const lessonStructureSchema = z.strictObject({
    slug: z.string(),
    title: z.string(),
    summary: z.string(),
    awsDocsUrl: z.url(),
});

const topicStructureSchema = z.strictObject({
    slug: z.string(),
    title: z.string(),
    description: z.string(),
    lessons: z.array(lessonStructureSchema),
});

// Title, weight and order of a domain come from the blueprint only; the structure adds topics.
const domainStructureSchema = z.strictObject({
    slug: z.string(),
    description: z.string(),
    topics: z.array(topicStructureSchema),
});

export const structureSchema = z.strictObject({
    title: z.string(),
    description: z.string(),
    domains: z.array(domainStructureSchema),
});

export type Blueprint = z.infer<typeof blueprintSchema>;
export type SourceEntry = z.infer<typeof sourcesSchema>[number];
export type SourceLockEntry = z.infer<typeof sourceLockEntrySchema>;
export type SourcesLock = z.infer<typeof sourcesLockSchema>;
export type LessonsLock = z.infer<typeof lessonsLockSchema>;
export type QuestionCitation = z.infer<typeof questionCitationSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Structure = z.infer<typeof structureSchema>;
export type LessonStructure = z.infer<typeof lessonStructureSchema>;

// Everything the content directory holds, parsed. Lesson Markdown is keyed "<topic-slug>/<lesson-slug>".
export type ContentFiles = {
    blueprint: Blueprint;
    structure: Structure;
    sources: SourceEntry[];
    lock: SourcesLock;
    questions: Question[];
    lessonBodies: Record<string, string>;
};
