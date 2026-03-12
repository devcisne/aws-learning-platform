import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773275220456 implements MigrationInterface {
    name = 'Migration1773275220456'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "question_options" ("id" varchar PRIMARY KEY NOT NULL, "questionId" varchar NOT NULL, "content" text NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_0830e64461a9fd7d31c229a8af" ON "question_options" ("questionId", "sortOrder") `);
        await queryRunner.query(`CREATE TABLE "questions" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "questionType" varchar CHECK( "questionType" IN ('single','multi') ) NOT NULL, "prompt" text NOT NULL, "explanation" text NOT NULL, "difficulty" varchar CHECK( "difficulty" IN ('easy','medium','hard') ) NOT NULL, "tags" text NOT NULL DEFAULT ('[]'), "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE INDEX "IDX_d2430c4562976ca1497ba2c17c" ON "questions" ("topicId", "isActive") `);
        await queryRunner.query(`CREATE TABLE "quiz_attempts" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "mode" varchar CHECK( "mode" IN ('topic','mixed','exam') ) NOT NULL, "topicId" varchar, "status" varchar CHECK( "status" IN ('in_progress','completed') ) NOT NULL DEFAULT ('in_progress'), "totalQuestions" integer NOT NULL, "startedAt" datetime NOT NULL, "finishedAt" datetime, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE INDEX "IDX_cdcbee19fcf5f6d883a637bc63" ON "quiz_attempts" ("userId", "status") `);
        await queryRunner.query(`DROP INDEX "IDX_0830e64461a9fd7d31c229a8af"`);
        await queryRunner.query(`CREATE TABLE "temporary_question_options" ("id" varchar PRIMARY KEY NOT NULL, "questionId" varchar NOT NULL, "content" text NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_c654af7759a681f1b1addbe35bf" FOREIGN KEY ("questionId") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_question_options"("id", "questionId", "content", "isCorrect", "sortOrder", "createdAt", "updatedAt") SELECT "id", "questionId", "content", "isCorrect", "sortOrder", "createdAt", "updatedAt" FROM "question_options"`);
        await queryRunner.query(`DROP TABLE "question_options"`);
        await queryRunner.query(`ALTER TABLE "temporary_question_options" RENAME TO "question_options"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_0830e64461a9fd7d31c229a8af" ON "question_options" ("questionId", "sortOrder") `);
        await queryRunner.query(`DROP INDEX "IDX_d2430c4562976ca1497ba2c17c"`);
        await queryRunner.query(`CREATE TABLE "temporary_questions" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "questionType" varchar CHECK( "questionType" IN ('single','multi') ) NOT NULL, "prompt" text NOT NULL, "explanation" text NOT NULL, "difficulty" varchar CHECK( "difficulty" IN ('easy','medium','hard') ) NOT NULL, "tags" text NOT NULL DEFAULT ('[]'), "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_e5d76861587b8a6472ec7a26c74" FOREIGN KEY ("topicId") REFERENCES "topics" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_questions"("id", "topicId", "questionType", "prompt", "explanation", "difficulty", "tags", "isActive", "createdAt", "updatedAt") SELECT "id", "topicId", "questionType", "prompt", "explanation", "difficulty", "tags", "isActive", "createdAt", "updatedAt" FROM "questions"`);
        await queryRunner.query(`DROP TABLE "questions"`);
        await queryRunner.query(`ALTER TABLE "temporary_questions" RENAME TO "questions"`);
        await queryRunner.query(`CREATE INDEX "IDX_d2430c4562976ca1497ba2c17c" ON "questions" ("topicId", "isActive") `);
        await queryRunner.query(`DROP INDEX "IDX_cdcbee19fcf5f6d883a637bc63"`);
        await queryRunner.query(`CREATE TABLE "temporary_quiz_attempts" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "mode" varchar CHECK( "mode" IN ('topic','mixed','exam') ) NOT NULL, "topicId" varchar, "status" varchar CHECK( "status" IN ('in_progress','completed') ) NOT NULL DEFAULT ('in_progress'), "totalQuestions" integer NOT NULL, "startedAt" datetime NOT NULL, "finishedAt" datetime, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_ff7b1d71fabdc7e1f4aff552859" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_991d705a34232643a34bb46eae8" FOREIGN KEY ("topicId") REFERENCES "topics" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_quiz_attempts"("id", "userId", "mode", "topicId", "status", "totalQuestions", "startedAt", "finishedAt", "createdAt", "updatedAt") SELECT "id", "userId", "mode", "topicId", "status", "totalQuestions", "startedAt", "finishedAt", "createdAt", "updatedAt" FROM "quiz_attempts"`);
        await queryRunner.query(`DROP TABLE "quiz_attempts"`);
        await queryRunner.query(`ALTER TABLE "temporary_quiz_attempts" RENAME TO "quiz_attempts"`);
        await queryRunner.query(`CREATE INDEX "IDX_cdcbee19fcf5f6d883a637bc63" ON "quiz_attempts" ("userId", "status") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_cdcbee19fcf5f6d883a637bc63"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" RENAME TO "temporary_quiz_attempts"`);
        await queryRunner.query(`CREATE TABLE "quiz_attempts" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "mode" varchar CHECK( "mode" IN ('topic','mixed','exam') ) NOT NULL, "topicId" varchar, "status" varchar CHECK( "status" IN ('in_progress','completed') ) NOT NULL DEFAULT ('in_progress'), "totalQuestions" integer NOT NULL, "startedAt" datetime NOT NULL, "finishedAt" datetime, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "quiz_attempts"("id", "userId", "mode", "topicId", "status", "totalQuestions", "startedAt", "finishedAt", "createdAt", "updatedAt") SELECT "id", "userId", "mode", "topicId", "status", "totalQuestions", "startedAt", "finishedAt", "createdAt", "updatedAt" FROM "temporary_quiz_attempts"`);
        await queryRunner.query(`DROP TABLE "temporary_quiz_attempts"`);
        await queryRunner.query(`CREATE INDEX "IDX_cdcbee19fcf5f6d883a637bc63" ON "quiz_attempts" ("userId", "status") `);
        await queryRunner.query(`DROP INDEX "IDX_d2430c4562976ca1497ba2c17c"`);
        await queryRunner.query(`ALTER TABLE "questions" RENAME TO "temporary_questions"`);
        await queryRunner.query(`CREATE TABLE "questions" ("id" varchar PRIMARY KEY NOT NULL, "topicId" varchar NOT NULL, "questionType" varchar CHECK( "questionType" IN ('single','multi') ) NOT NULL, "prompt" text NOT NULL, "explanation" text NOT NULL, "difficulty" varchar CHECK( "difficulty" IN ('easy','medium','hard') ) NOT NULL, "tags" text NOT NULL DEFAULT ('[]'), "isActive" boolean NOT NULL DEFAULT (1), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "questions"("id", "topicId", "questionType", "prompt", "explanation", "difficulty", "tags", "isActive", "createdAt", "updatedAt") SELECT "id", "topicId", "questionType", "prompt", "explanation", "difficulty", "tags", "isActive", "createdAt", "updatedAt" FROM "temporary_questions"`);
        await queryRunner.query(`DROP TABLE "temporary_questions"`);
        await queryRunner.query(`CREATE INDEX "IDX_d2430c4562976ca1497ba2c17c" ON "questions" ("topicId", "isActive") `);
        await queryRunner.query(`DROP INDEX "IDX_0830e64461a9fd7d31c229a8af"`);
        await queryRunner.query(`ALTER TABLE "question_options" RENAME TO "temporary_question_options"`);
        await queryRunner.query(`CREATE TABLE "question_options" ("id" varchar PRIMARY KEY NOT NULL, "questionId" varchar NOT NULL, "content" text NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "sortOrder" integer NOT NULL DEFAULT (0), "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "question_options"("id", "questionId", "content", "isCorrect", "sortOrder", "createdAt", "updatedAt") SELECT "id", "questionId", "content", "isCorrect", "sortOrder", "createdAt", "updatedAt" FROM "temporary_question_options"`);
        await queryRunner.query(`DROP TABLE "temporary_question_options"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_0830e64461a9fd7d31c229a8af" ON "question_options" ("questionId", "sortOrder") `);
        await queryRunner.query(`DROP INDEX "IDX_cdcbee19fcf5f6d883a637bc63"`);
        await queryRunner.query(`DROP TABLE "quiz_attempts"`);
        await queryRunner.query(`DROP INDEX "IDX_d2430c4562976ca1497ba2c17c"`);
        await queryRunner.query(`DROP TABLE "questions"`);
        await queryRunner.query(`DROP INDEX "IDX_0830e64461a9fd7d31c229a8af"`);
        await queryRunner.query(`DROP TABLE "question_options"`);
    }

}
