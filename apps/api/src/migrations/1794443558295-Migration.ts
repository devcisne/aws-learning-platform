import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration1794443558295 implements MigrationInterface {
    name = 'Migration1794443558295';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "questions" ADD COLUMN "seedKey" varchar`);
        await queryRunner.query(`ALTER TABLE "questions" ADD COLUMN "taskStatement" varchar`);
        await queryRunner.query(`ALTER TABLE "questions" ADD COLUMN "sourceRefs" text NOT NULL DEFAULT ('[]')`);
        await queryRunner.query(`ALTER TABLE "questions" ADD COLUMN "needsReview" boolean NOT NULL DEFAULT (0)`);
        await queryRunner.query(`ALTER TABLE "questions" ADD COLUMN "reviewReason" text`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_questions_seedKey" ON "questions" ("seedKey") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "IDX_questions_seedKey"`);
        await queryRunner.query(`ALTER TABLE "questions" DROP COLUMN "reviewReason"`);
        await queryRunner.query(`ALTER TABLE "questions" DROP COLUMN "needsReview"`);
        await queryRunner.query(`ALTER TABLE "questions" DROP COLUMN "sourceRefs"`);
        await queryRunner.query(`ALTER TABLE "questions" DROP COLUMN "taskStatement"`);
        await queryRunner.query(`ALTER TABLE "questions" DROP COLUMN "seedKey"`);
    }
}
