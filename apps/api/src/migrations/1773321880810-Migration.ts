import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773321880810 implements MigrationInterface {
    name = 'Migration1773321880810'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_refresh_sessions" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "tokenHash" varchar NOT NULL, "expiresAt" datetime NOT NULL, "revokedAt" datetime, "replacedBySessionId" varchar, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE INDEX "IDX_auth_refresh_sessions_userId" ON "auth_refresh_sessions" ("userId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_auth_refresh_sessions_tokenHash" ON "auth_refresh_sessions" ("tokenHash") `);
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_userId"`);
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_tokenHash"`);
        await queryRunner.query(`CREATE TABLE "temporary_auth_refresh_sessions" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "tokenHash" varchar NOT NULL, "expiresAt" datetime NOT NULL, "revokedAt" datetime, "replacedBySessionId" varchar, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_14b2e0d5018eb12c7da24c87cbf" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_auth_refresh_sessions"("id", "userId", "tokenHash", "expiresAt", "revokedAt", "replacedBySessionId", "createdAt", "updatedAt") SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "replacedBySessionId", "createdAt", "updatedAt" FROM "auth_refresh_sessions"`);
        await queryRunner.query(`DROP TABLE "auth_refresh_sessions"`);
        await queryRunner.query(`ALTER TABLE "temporary_auth_refresh_sessions" RENAME TO "auth_refresh_sessions"`);
        await queryRunner.query(`CREATE INDEX "IDX_auth_refresh_sessions_userId" ON "auth_refresh_sessions" ("userId") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_auth_refresh_sessions_tokenHash" ON "auth_refresh_sessions" ("tokenHash") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_tokenHash"`);
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_userId"`);
        await queryRunner.query(`ALTER TABLE "auth_refresh_sessions" RENAME TO "temporary_auth_refresh_sessions"`);
        await queryRunner.query(`CREATE TABLE "auth_refresh_sessions" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "tokenHash" varchar NOT NULL, "expiresAt" datetime NOT NULL, "revokedAt" datetime, "replacedBySessionId" varchar, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "auth_refresh_sessions"("id", "userId", "tokenHash", "expiresAt", "revokedAt", "replacedBySessionId", "createdAt", "updatedAt") SELECT "id", "userId", "tokenHash", "expiresAt", "revokedAt", "replacedBySessionId", "createdAt", "updatedAt" FROM "temporary_auth_refresh_sessions"`);
        await queryRunner.query(`DROP TABLE "temporary_auth_refresh_sessions"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_auth_refresh_sessions_tokenHash" ON "auth_refresh_sessions" ("tokenHash") `);
        await queryRunner.query(`CREATE INDEX "IDX_auth_refresh_sessions_userId" ON "auth_refresh_sessions" ("userId") `);
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_tokenHash"`);
        await queryRunner.query(`DROP INDEX "IDX_auth_refresh_sessions_userId"`);
        await queryRunner.query(`DROP TABLE "auth_refresh_sessions"`);
    }

}
