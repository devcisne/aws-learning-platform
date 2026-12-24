import { describe, expect, it } from 'vitest';
import { openDatabase } from './connection';
import { assertMigrated, DatabaseNotMigratedError, migrateDatabase, migrationStatus } from './migrate';
import { users } from './schema';

describe('migrateDatabase', () => {
    it('applies every migration to an empty database and reports it', () => {
        const db = openDatabase(':memory:');

        const result = migrateDatabase(db);

        expect(result.total).toBeGreaterThan(0);
        expect(result.appliedNow).toBe(result.total);
        expect(migrationStatus(db)).toEqual({ applied: result.total, total: result.total });
    });

    it('does nothing on a second run and keeps the data', () => {
        const db = openDatabase(':memory:');
        migrateDatabase(db);
        db.insert(users).values({ id: 'u1', email: 'a@example.com', name: 'A', passwordHash: 'h', createdAt: 1 }).run();

        const second = migrateDatabase(db);

        expect(second.appliedNow).toBe(0);
        expect(db.select().from(users).all()).toHaveLength(1);
    });
});

describe('assertMigrated', () => {
    it('refuses an empty database with a message naming pnpm db:migrate', () => {
        const db = openDatabase(':memory:');

        expect(() => assertMigrated(db)).toThrow(DatabaseNotMigratedError);
        expect(() => assertMigrated(db)).toThrow(/pnpm db:migrate/);
    });

    it('refuses a database that is missing a migration', () => {
        const db = openDatabase(':memory:');
        migrateDatabase(db);
        db.$client.exec('DELETE FROM __drizzle_migrations');

        expect(() => assertMigrated(db)).toThrow(/0 of \d+ migrations applied.*pnpm db:migrate/);
    });

    it('accepts a migrated database', () => {
        const db = openDatabase(':memory:');
        migrateDatabase(db);

        expect(() => assertMigrated(db)).not.toThrow();
    });
});
