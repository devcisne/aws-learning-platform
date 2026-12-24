import 'server-only';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export type AppDatabase = ReturnType<typeof drizzle>;

const IN_MEMORY = ':memory:';

// Foreign keys are off by default in SQLite and must be enabled on every connection.
// WAL lets reads proceed while a write is in progress.
export const openDatabase = (filename: string): AppDatabase => {
    if (filename !== IN_MEMORY) {
        mkdirSync(path.dirname(filename), { recursive: true });
    }
    const client = new Database(filename);
    client.pragma('journal_mode = WAL');
    client.pragma('foreign_keys = ON');
    return drizzle({ client });
};
