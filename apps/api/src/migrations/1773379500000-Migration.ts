import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration1773379500000 implements MigrationInterface {
    name = 'Migration1773379500000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(
            `CREATE TABLE "quiz_attempt_questions" ("id" varchar PRIMARY KEY NOT NULL, "attemptId" varchar NOT NULL, "questionId" varchar NOT NULL, "orderIndex" integer NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_2f91cba931b8a2f6ab5dfe51f9f" FOREIGN KEY ("attemptId") REFERENCES "quiz_attempts" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_d2a8b0ff05a7e58a8f2b22a9a5b" FOREIGN KEY ("questionId") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_0a94d0053d1d21bcb9ea6565ff" ON "quiz_attempt_questions" ("attemptId", "questionId") `,
        );
        await queryRunner.query(
            `CREATE UNIQUE INDEX "IDX_16f0d7e991c13807f9cf3a2eda" ON "quiz_attempt_questions" ("attemptId", "orderIndex") `,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_16f0d7e991c13807f9cf3a2eda"`);
        await queryRunner.query(`DROP INDEX "IDX_0a94d0053d1d21bcb9ea6565ff"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_questions"`);
    }
}
