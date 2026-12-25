import type { Catalog } from '../content/catalog';
import type { AppDatabase } from '../db/connection';

// Everything starting an attempt depends on, passed in so tests can use a memory database, a small catalog, a fixed
// clock and a seeded random source.
export type QuizDeps = {
    db: AppDatabase;
    catalog: Catalog;
    // Milliseconds since the Unix epoch.
    now: () => number;
    // From 0 up to, but not including, 1, like Math.random.
    random: () => number;
};

// Once an attempt has started it is read, scored and reviewed from its own copy of its questions. The type has no
// catalog, so reading the current content from these operations does not compile.
export type AttemptDeps = Pick<QuizDeps, 'db' | 'now'>;
