import { MigrationInterface, QueryRunner } from 'typeorm';

export class Migration1794358342318 implements MigrationInterface {
    name = 'Migration1794358342318';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN "timeLimitSeconds" integer`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN "expiresAt" datetime`);
        await queryRunner.query(
            `ALTER TABLE "quiz_attempts" ADD COLUMN "finishReason" varchar CHECK( "finishReason" IN ('manual','expired') )`,
        );
        await queryRunner.query(`UPDATE "quiz_attempts" SET "finishReason" = 'manual' WHERE "status" = 'completed'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN "finishReason"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN "expiresAt"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN "timeLimitSeconds"`);
    }
}
