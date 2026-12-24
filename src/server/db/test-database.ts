import { openDatabase, type AppDatabase } from './connection';
import { migrateDatabase } from './migrate';

// An empty in-memory database built by the real migration files, so tests run against the schema that ships.
export const createTestDatabase = (): AppDatabase => {
    const db = openDatabase(':memory:');
    migrateDatabase(db);
    return db;
};
