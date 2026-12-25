import { describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../db/test-database';
import { quizDeps } from './quiz-deps';
import { catalogOf } from './test-support';

const db = createTestDatabase();
const catalog = catalogOf([1, 0, 0, 0]);
// Read when `quizDeps` is called, not when the module loads.
vi.mock('../db/app-database', () => ({ getAppDatabase: () => db }));
vi.mock('../content/current-catalog', () => ({ getCatalog: () => catalog }));

describe('quizDeps', () => {
    it('uses the shared database and the loaded catalog, the system clock and a random source from 0 to 1', () => {
        const deps = quizDeps();

        expect(deps.db).toBe(db);
        expect(deps.catalog).toBe(catalog);
        expect(Math.abs(deps.now() - Date.now())).toBeLessThan(1000);
        const draws = Array.from({ length: 50 }, () => deps.random());
        expect(draws.every((draw) => draw >= 0 && draw < 1)).toBe(true);
    });
});
