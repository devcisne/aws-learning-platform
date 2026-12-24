import 'server-only';
import { z } from 'zod';
import { openDatabase, type AppDatabase } from './connection';

const databasePathSchema = z.string().min(1).default('data/app.sqlite');

let appDatabase: AppDatabase | undefined;

// Opened on first use so that importing this module (for example during `next build`) never creates a file.
export const getAppDatabase = (): AppDatabase => {
    appDatabase ??= openDatabase(databasePathSchema.parse(process.env.DATABASE_PATH));
    return appDatabase;
};
