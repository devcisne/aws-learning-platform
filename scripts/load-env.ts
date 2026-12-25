import { loadEnvConfig } from '@next/env';

// Next.js reads .env.local and the other env files for the app, but a script run with tsx does not, so a
// DATABASE_PATH set there would be used by the app and ignored by `pnpm db:migrate`. This loads the same files
// with Next's own loader, in production mode like `pnpm start`, and variables already in the environment win.
// Call it before anything reads `process.env`.
export const loadProjectEnv = (directory: string = process.cwd()): void => {
    loadEnvConfig(directory, false);
};
