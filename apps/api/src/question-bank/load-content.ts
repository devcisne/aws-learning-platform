import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Blueprint, QuestionBankContent, QuestionSeed, SourceEntry, SourcesLock } from './types';

export const DEFAULT_CONTENT_DIR = resolve(__dirname, '../../content/dva-c02');
export const CACHE_DIR = resolve(__dirname, '../../content/.cache');

const readJson = <T>(path: string, fallback?: T): T => {
    if (!existsSync(path)) {
        if (fallback !== undefined) return fallback;
        throw new Error(`[question-bank] Missing content file: ${path}`);
    }
    return JSON.parse(readFileSync(path, 'utf8')) as T;
};

export const contentPaths = (contentDir: string = DEFAULT_CONTENT_DIR) => ({
    blueprint: join(contentDir, 'blueprint.json'),
    sources: join(contentDir, 'sources.json'),
    lock: join(contentDir, 'sources.lock.json'),
    questions: join(contentDir, 'questions'),
});

// Questions are split by domain file; the bank is their concatenation in file-name order.
export const loadQuestionBankContent = (contentDir: string = DEFAULT_CONTENT_DIR): QuestionBankContent => {
    const paths = contentPaths(contentDir);
    const questionFiles = existsSync(paths.questions)
        ? readdirSync(paths.questions).filter((file) => file.endsWith('.json')).sort()
        : [];

    return {
        blueprint: readJson<Blueprint>(paths.blueprint),
        sources: readJson<SourceEntry[]>(paths.sources, []),
        lock: readJson<SourcesLock>(paths.lock, {}),
        questions: questionFiles.flatMap((file) => readJson<QuestionSeed[]>(join(paths.questions, file))),
    };
};
