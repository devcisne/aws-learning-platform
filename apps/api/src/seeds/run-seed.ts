import 'reflect-metadata';
import { AppDataSource } from '../database/data-source';
import { seedDvaC02QuestionBank, seedDvaC02Structure } from './dva-c02.seed';

const run = async () => {
    await AppDataSource.initialize();

    try {
        await seedDvaC02Structure(AppDataSource);
        const summary = await seedDvaC02QuestionBank(AppDataSource);
        console.log('[seed] DVA-C02 structure seeded successfully');
        console.log(
            `[seed] Question bank: ${summary.inserted} inserted, ${summary.updated} updated, `
            + `${summary.retired} retired, ${summary.flagged} flagged for review`,
        );
    } finally {
        await AppDataSource.destroy();
    }
};

run().catch((error) => {
    console.error('[seed] Failed to seed DVA-C02 structure:', error);
    process.exit(1);
});
