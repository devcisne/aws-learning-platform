import { QuestionDifficulty, QuestionType } from '../entities';

export type BlueprintTaskStatement = {
    id: string;
    text: string;
    // "Knowledge of" / "Skills in" bullets from the exam guide; they scope what questions may test.
    knowledge: string[];
    skills: string[];
};

export type BlueprintDomain = {
    slug: string;
    title: string;
    weightPercent: number;
    sortOrder: number;
    taskStatements: BlueprintTaskStatement[];
};

export type Blueprint = {
    examCode: string;
    guide: {
        url: string;
        version: string;
        sha256: string;
        fetchedAt: string;
    };
    domains: BlueprintDomain[];
};

export type SourceEntry = {
    id: string;
    url: string;
    title: string;
};

export type SourceLockEntry = {
    url: string;
    fetchedAt: string;
    etag: string | null;
    lastModified: string | null;
    sections: Record<string, string>;
};

export type SourcesLock = Record<string, SourceLockEntry>;

export type QuestionCitation = {
    sourceId: string;
    anchor: string;
    sha256: string;
};

export type QuestionOptionSeed = {
    content: string;
    isCorrect: boolean;
};

export type QuestionSeed = {
    key: string;
    topicSlug: string;
    taskStatement: string;
    questionType: QuestionType;
    difficulty: QuestionDifficulty;
    prompt: string;
    explanation: string;
    tags: string[];
    options: QuestionOptionSeed[];
    sources: QuestionCitation[];
};

export type QuestionBankContent = {
    blueprint: Blueprint;
    sources: SourceEntry[];
    lock: SourcesLock;
    questions: QuestionSeed[];
};
