import 'server-only';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import path from 'node:path';
import type { AppDatabase } from './connection';

// pnpm scripts, Vitest and `next start` all run from the repository root, as the content loader also assumes.
export const migrationsFolder = (): string => path.resolve(process.cwd(), 'drizzle');

// Drizzle records each applied migration as a row in this table.
const MIGRATIONS_TABLE = '__drizzle_migrations';

export type MigrationStatus = { applied: number; total: number };

export const totalMigrations = (): number => readMigrationFiles({ migrationsFolder: migrationsFolder() }).length;

export const migrationStatus = (db: AppDatabase): MigrationStatus => {
    const total = totalMigrations();
    const hasTable = db.$client
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(MIGRATIONS_TABLE);
    if (hasTable === undefined) return { applied: 0, total };

    // better-sqlite3 types a row as unknown; this query always returns exactly one row with this column.
    const row = db.$client.prepare(`SELECT count(*) AS count FROM ${MIGRATIONS_TABLE}`).get() as { count: number };
    return { applied: row.count, total };
};

// Applies the migrations that are missing. Safe to repeat: applied ones are skipped.
export const migrateDatabase = (db: AppDatabase): MigrationStatus & { appliedNow: number } => {
    const before = migrationStatus(db);
    migrate(db, { migrationsFolder: migrationsFolder() });
    return { ...before, applied: before.total, appliedNow: before.total - before.applied };
};

export class DatabaseNotMigratedError extends Error {
    constructor({ applied, total }: MigrationStatus) {
        super(`The database is not up to date (${applied} of ${total} migrations applied). Run \`pnpm db:migrate\`.`);
        this.name = 'DatabaseNotMigratedError';
    }
}

export const assertMigrated = (db: AppDatabase): void => {
    const status = migrationStatus(db);
    if (status.applied < status.total) throw new DatabaseNotMigratedError(status);
};
