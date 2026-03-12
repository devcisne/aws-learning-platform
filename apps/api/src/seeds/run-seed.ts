import 'reflect-metadata';
import { AppDataSource } from '../database/data-source';
import { seedDvaC02QuestionBank, seedDvaC02Structure } from './dva-c02.seed';

async function run() {
    await AppDataSource.initialize();

    try {
        await seedDvaC02Structure(AppDataSource);
        await seedDvaC02QuestionBank(AppDataSource);
        console.log('[seed] DVA-C02 structure seeded successfully');
    } finally {
        await AppDataSource.destroy();
    }
}

run().catch((error) => {
    console.error('[seed] Failed to seed DVA-C02 structure:', error);
    process.exit(1);
});
