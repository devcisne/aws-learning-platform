import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773100191247 implements MigrationInterface {
    name = 'Migration1773100191247'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "exams" ("id" varchar PRIMARY KEY NOT NULL, "code" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "UQ_7ecd08a5f9e0d003a69791cf20b" UNIQUE ("code"))`);
        await queryRunner.query(`CREATE TABLE "domains" ("id" varchar PRIMARY KEY NOT NULL, "examId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "weightPercent" integer, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9c0b37bb3a5fa330ef29d3119f" ON "domains" ("examId", "slug") `);
        await queryRunner.query(`CREATE TABLE "topics" ("id" varchar PRIMARY KEY NOT NULL, "domainId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_fc3bcd66cdf75d264cf31871b6" ON "topics" ("domainId", "slug") `);
        await queryRunner.query(`CREATE TABLE "lessons" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "summary" text, "contentMarkdown" text NOT NULL, "awsDocsUrl" text, "sortOrder" integer NOT NULL DEFAULT (0), "isPublished" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_d5f85504d85ea37da766642ba2" ON "lessons" ("topicId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_9c0b37bb3a5fa330ef29d3119f"`);
        await queryRunner.query(`CREATE TABLE "temporary_domains" ("id" varchar PRIMARY KEY NOT NULL, "examId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "weightPercent" integer, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_3139a41e799880d7b8d493af279" FOREIGN KEY ("examId") REFERENCES "exams" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_domains"("id", "examId", "slug", "title", "description", "weightPercent", "sortOrder", "createdAt", "updatedAt") SELECT "id", "examId", "slug", "title", "description", "weightPercent", "sortOrder", "createdAt", "updatedAt" FROM "domains"`);
        await queryRunner.query(`DROP TABLE "domains"`);
        await queryRunner.query(`ALTER TABLE "temporary_domains" RENAME TO "domains"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9c0b37bb3a5fa330ef29d3119f" ON "domains" ("examId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_fc3bcd66cdf75d264cf31871b6"`);
        await queryRunner.query(`CREATE TABLE "temporary_topics" ("id" varchar PRIMARY KEY NOT NULL, "domainId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_c964b0bbd4c55e3dc708b93893d" FOREIGN KEY ("domainId") REFERENCES "domains" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_topics"("id", "domainId", "slug", "title", "description", "sortOrder", "createdAt", "updatedAt") SELECT "id", "domainId", "slug", "title", "description", "sortOrder", "createdAt", "updatedAt" FROM "topics"`);
        await queryRunner.query(`DROP TABLE "topics"`);
        await queryRunner.query(`ALTER TABLE "temporary_topics" RENAME TO "topics"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_fc3bcd66cdf75d264cf31871b6" ON "topics" ("domainId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_d5f85504d85ea37da766642ba2"`);
        await queryRunner.query(`CREATE TABLE "temporary_lessons" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "summary" text, "contentMarkdown" text NOT NULL, "awsDocsUrl" text, "sortOrder" integer NOT NULL DEFAULT (0), "isPublished" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_20c24f7ba9501d5e7be3b4f621a" FOREIGN KEY ("topicId") REFERENCES "topics" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_lessons"("id", "topicId", "slug", "title", "summary", "contentMarkdown", "awsDocsUrl", "sortOrder", "isPublished", "createdAt", "updatedAt") SELECT "id", "topicId", "slug", "title", "summary", "contentMarkdown", "awsDocsUrl", "sortOrder", "isPublished", "createdAt", "updatedAt" FROM "lessons"`);
        await queryRunner.query(`DROP TABLE "lessons"`);
        await queryRunner.query(`ALTER TABLE "temporary_lessons" RENAME TO "lessons"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_d5f85504d85ea37da766642ba2" ON "lessons" ("topicId", "slug") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_d5f85504d85ea37da766642ba2"`);
        await queryRunner.query(`ALTER TABLE "lessons" RENAME TO "temporary_lessons"`);
        await queryRunner.query(`CREATE TABLE "lessons" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "summary" text, "contentMarkdown" text NOT NULL, "awsDocsUrl" text, "sortOrder" integer NOT NULL DEFAULT (0), "isPublished" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "lessons"("id", "topicId", "slug", "title", "summary", "contentMarkdown", "awsDocsUrl", "sortOrder", "isPublished", "createdAt", "updatedAt") SELECT "id", "topicId", "slug", "title", "summary", "contentMarkdown", "awsDocsUrl", "sortOrder", "isPublished", "createdAt", "updatedAt" FROM "temporary_lessons"`);
        await queryRunner.query(`DROP TABLE "temporary_lessons"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_d5f85504d85ea37da766642ba2" ON "lessons" ("topicId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_fc3bcd66cdf75d264cf31871b6"`);
        await queryRunner.query(`ALTER TABLE "topics" RENAME TO "temporary_topics"`);
        await queryRunner.query(`CREATE TABLE "topics" ("id" varchar PRIMARY KEY NOT NULL, "domainId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "topics"("id", "domainId", "slug", "title", "description", "sortOrder", "createdAt", "updatedAt") SELECT "id", "domainId", "slug", "title", "description", "sortOrder", "createdAt", "updatedAt" FROM "temporary_topics"`);
        await queryRunner.query(`DROP TABLE "temporary_topics"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_fc3bcd66cdf75d264cf31871b6" ON "topics" ("domainId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_9c0b37bb3a5fa330ef29d3119f"`);
        await queryRunner.query(`ALTER TABLE "domains" RENAME TO "temporary_domains"`);
        await queryRunner.query(`CREATE TABLE "domains" ("id" varchar PRIMARY KEY NOT NULL, "examId" varchar NOT NULL, "slug" varchar NOT NULL, "title" varchar NOT NULL, "description" text, "weightPercent" integer, "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "domains"("id", "examId", "slug", "title", "description", "weightPercent", "sortOrder", "createdAt", "updatedAt") SELECT "id", "examId", "slug", "title", "description", "weightPercent", "sortOrder", "createdAt", "updatedAt" FROM "temporary_domains"`);
        await queryRunner.query(`DROP TABLE "temporary_domains"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9c0b37bb3a5fa330ef29d3119f" ON "domains" ("examId", "slug") `);
        await queryRunner.query(`DROP INDEX "IDX_d5f85504d85ea37da766642ba2"`);
        await queryRunner.query(`DROP TABLE "lessons"`);
        await queryRunner.query(`DROP INDEX "IDX_fc3bcd66cdf75d264cf31871b6"`);
        await queryRunner.query(`DROP TABLE "topics"`);
        await queryRunner.query(`DROP INDEX "IDX_9c0b37bb3a5fa330ef29d3119f"`);
        await queryRunner.query(`DROP TABLE "domains"`);
        await queryRunner.query(`DROP TABLE "exams"`);
    }

}
