import { z } from 'zod';

const databasePathSchema = z.string().min(1).default('data/app.sqlite');

// The one place that decides which file is the database, so the app and `pnpm db:migrate` always agree.
export const databasePath = (): string => databasePathSchema.parse(process.env.DATABASE_PATH);
