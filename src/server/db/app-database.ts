import 'server-only';
import { existsSync } from 'node:fs';
import { globalSlot } from '../global-slot';
import { openDatabase, type AppDatabase } from './connection';
import { databasePath } from './database-path';
import { assertMigrated, DatabaseNotMigratedError, totalMigrations } from './migrate';

const slot = globalSlot<AppDatabase>('aws-learning-platform.database');

// Opened on first use so that importing this module (for example during `next build`) never creates a file.
// A database that is not migrated is refused here, before any query, so the failure names `pnpm db:migrate`
// instead of surfacing as "no such table". Nothing is cached on failure, so the app recovers once migrated.
export const getAppDatabase = (): AppDatabase => {
    const existing = slot.get();
    if (existing) return existing;

    const filename = databasePath();
    // A file that does not exist cannot be migrated. Refusing before opening it avoids leaving an empty one behind.
    if (!existsSync(filename)) throw new DatabaseNotMigratedError({ applied: 0, total: totalMigrations() });

    const db = openDatabase(filename);
    try {
        assertMigrated(db);
    } catch (error) {
        db.$client.close();
        throw error;
    }
    slot.set(db);
    return db;
};

// Called once when the server starts, so a deployment with a missing migration stops instead of looking healthy
// until the first query. It opens the connection that requests then reuse.
export const initializeAppDatabase = (): void => {
    try {
        getAppDatabase();
    } catch (error) {
        if (!(error instanceof DatabaseNotMigratedError)) throw error;
        console.error(`${error.message} Not starting.`);
        process.exit(1);
    }
};

export const closeAppDatabase = (): void => {
    slot.get()?.$client.close();
    slot.set(undefined);
};
