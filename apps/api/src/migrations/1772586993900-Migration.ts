import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1772586993900 implements MigrationInterface {
    name = 'Migration1772586993900'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "users" ("id" varchar PRIMARY KEY NOT NULL, "email" varchar NOT NULL, "name" varchar NOT NULL, "passwordHash" varchar NOT NULL, "role" varchar CHECK( "role" IN ('student','admin') ) NOT NULL DEFAULT ('student'), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"))`);
        await queryRunner.query(`CREATE TABLE "items" ("id" varchar PRIMARY KEY NOT NULL, "title" varchar NOT NULL, "description" text, "creatorId" varchar NOT NULL, "priceCents" integer NOT NULL, "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE TABLE "temporary_items" ("id" varchar PRIMARY KEY NOT NULL, "title" varchar NOT NULL, "description" text, "creatorId" varchar NOT NULL, "priceCents" integer NOT NULL, "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_8a08415a3c4f2a94d0e4d32ceef" FOREIGN KEY ("creatorId") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_items"("id", "title", "description", "creatorId", "priceCents", "isActive", "createdAt", "updatedAt") SELECT "id", "title", "description", "creatorId", "priceCents", "isActive", "createdAt", "updatedAt" FROM "items"`);
        await queryRunner.query(`DROP TABLE "items"`);
        await queryRunner.query(`ALTER TABLE "temporary_items" RENAME TO "items"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "items" RENAME TO "temporary_items"`);
        await queryRunner.query(`CREATE TABLE "items" ("id" varchar PRIMARY KEY NOT NULL, "title" varchar NOT NULL, "description" text, "creatorId" varchar NOT NULL, "priceCents" integer NOT NULL, "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "items"("id", "title", "description", "creatorId", "priceCents", "isActive", "createdAt", "updatedAt") SELECT "id", "title", "description", "creatorId", "priceCents", "isActive", "createdAt", "updatedAt" FROM "temporary_items"`);
        await queryRunner.query(`DROP TABLE "temporary_items"`);
        await queryRunner.query(`DROP TABLE "items"`);
        await queryRunner.query(`DROP TABLE "users"`);
    }

}
