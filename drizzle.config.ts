import { defineConfig } from 'drizzle-kit';

// Used by `pnpm db:generate` only. Migrations are applied by scripts/db-migrate.ts, which reads DATABASE_PATH.
export default defineConfig({
    dialect: 'sqlite',
    schema: './src/server/db/schema.ts',
    out: './drizzle',
});
