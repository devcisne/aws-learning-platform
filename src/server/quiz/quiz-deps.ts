import 'server-only';
import { getCatalog } from '../content/current-catalog';
import { getAppDatabase } from '../db/app-database';
import type { QuizDeps } from './types';

// The real dependencies, for Server Actions and pages. Built per call, so each uses the shared database connection
// and the catalog loaded at startup. `Math.random` is enough for choosing and shuffling questions: nothing here
// depends on the choice being unpredictable.
export const quizDeps = (): QuizDeps => ({
    db: getAppDatabase(),
    catalog: getCatalog(),
    now: Date.now,
    random: Math.random,
});
