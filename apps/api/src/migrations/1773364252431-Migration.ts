import { MigrationInterface, QueryRunner } from "typeorm";

export class Migration1773364252431 implements MigrationInterface {
    name = 'Migration1773364252431'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "quiz_attempt_answers" ("id" varchar PRIMARY KEY NOT NULL, "attemptId" varchar NOT NULL, "questionId" varchar NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "scoreAwarded" integer NOT NULL DEFAULT (0), "answeredAt" datetime NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9ae6c343255692334a8e1a26ea" ON "quiz_attempt_answers" ("attemptId", "questionId") `);
        await queryRunner.query(`CREATE TABLE "quiz_attempt_answer_options" ("id" varchar PRIMARY KEY NOT NULL, "attemptAnswerId" varchar NOT NULL, "optionId" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_05728d974259c0528d9ec0cd36" ON "quiz_attempt_answer_options" ("attemptAnswerId", "optionId") `);
        await queryRunner.query(`DROP INDEX "IDX_9ae6c343255692334a8e1a26ea"`);
        await queryRunner.query(`CREATE TABLE "temporary_quiz_attempt_answers" ("id" varchar PRIMARY KEY NOT NULL, "attemptId" varchar NOT NULL, "questionId" varchar NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "scoreAwarded" integer NOT NULL DEFAULT (0), "answeredAt" datetime NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_5fe7118101facbd40e303ffb8a5" FOREIGN KEY ("attemptId") REFERENCES "quiz_attempts" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_09c6be8dfd0c8de3c1e7551dbac" FOREIGN KEY ("questionId") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_quiz_attempt_answers"("id", "attemptId", "questionId", "isCorrect", "scoreAwarded", "answeredAt", "createdAt", "updatedAt") SELECT "id", "attemptId", "questionId", "isCorrect", "scoreAwarded", "answeredAt", "createdAt", "updatedAt" FROM "quiz_attempt_answers"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_answers"`);
        await queryRunner.query(`ALTER TABLE "temporary_quiz_attempt_answers" RENAME TO "quiz_attempt_answers"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9ae6c343255692334a8e1a26ea" ON "quiz_attempt_answers" ("attemptId", "questionId") `);
        await queryRunner.query(`DROP INDEX "IDX_05728d974259c0528d9ec0cd36"`);
        await queryRunner.query(`CREATE TABLE "temporary_quiz_attempt_answer_options" ("id" varchar PRIMARY KEY NOT NULL, "attemptAnswerId" varchar NOT NULL, "optionId" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_df5e97cebc0ad8ddc537150959c" FOREIGN KEY ("attemptAnswerId") REFERENCES "quiz_attempt_answers" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_417f1868c0e035bb33850e4d478" FOREIGN KEY ("optionId") REFERENCES "question_options" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
        await queryRunner.query(`INSERT INTO "temporary_quiz_attempt_answer_options"("id", "attemptAnswerId", "optionId", "createdAt") SELECT "id", "attemptAnswerId", "optionId", "createdAt" FROM "quiz_attempt_answer_options"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_answer_options"`);
        await queryRunner.query(`ALTER TABLE "temporary_quiz_attempt_answer_options" RENAME TO "quiz_attempt_answer_options"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_05728d974259c0528d9ec0cd36" ON "quiz_attempt_answer_options" ("attemptAnswerId", "optionId") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_05728d974259c0528d9ec0cd36"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_answer_options" RENAME TO "temporary_quiz_attempt_answer_options"`);
        await queryRunner.query(`CREATE TABLE "quiz_attempt_answer_options" ("id" varchar PRIMARY KEY NOT NULL, "attemptAnswerId" varchar NOT NULL, "optionId" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "quiz_attempt_answer_options"("id", "attemptAnswerId", "optionId", "createdAt") SELECT "id", "attemptAnswerId", "optionId", "createdAt" FROM "temporary_quiz_attempt_answer_options"`);
        await queryRunner.query(`DROP TABLE "temporary_quiz_attempt_answer_options"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_05728d974259c0528d9ec0cd36" ON "quiz_attempt_answer_options" ("attemptAnswerId", "optionId") `);
        await queryRunner.query(`DROP INDEX "IDX_9ae6c343255692334a8e1a26ea"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_answers" RENAME TO "temporary_quiz_attempt_answers"`);
        await queryRunner.query(`CREATE TABLE "quiz_attempt_answers" ("id" varchar PRIMARY KEY NOT NULL, "attemptId" varchar NOT NULL, "questionId" varchar NOT NULL, "isCorrect" boolean NOT NULL DEFAULT (0), "scoreAwarded" integer NOT NULL DEFAULT (0), "answeredAt" datetime NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "updatedAt" datetime NOT NULL DEFAULT (datetime('now')))`);
        await queryRunner.query(`INSERT INTO "quiz_attempt_answers"("id", "attemptId", "questionId", "isCorrect", "scoreAwarded", "answeredAt", "createdAt", "updatedAt") SELECT "id", "attemptId", "questionId", "isCorrect", "scoreAwarded", "answeredAt", "createdAt", "updatedAt" FROM "temporary_quiz_attempt_answers"`);
        await queryRunner.query(`DROP TABLE "temporary_quiz_attempt_answers"`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_9ae6c343255692334a8e1a26ea" ON "quiz_attempt_answers" ("attemptId", "questionId") `);
        await queryRunner.query(`DROP INDEX "IDX_05728d974259c0528d9ec0cd36"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_answer_options"`);
        await queryRunner.query(`DROP INDEX "IDX_9ae6c343255692334a8e1a26ea"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_answers"`);
    }

}
