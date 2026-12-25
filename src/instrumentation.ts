// Runs once when the server starts. The checks read files and open the database, so they only run in Node.js.
// They are skipped during `next build`: exiting from inside the build would hide the errors among build output,
// the build is guarded by the content tests that `pnpm check` runs before it, and the build must work on a
// machine that has no database yet.
export const register = async (): Promise<void> => {
    if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;

    const { initializeCatalog } = await import('./server/content/current-catalog');
    initializeCatalog();

    const { initializeAppDatabase } = await import('./server/db/app-database');
    initializeAppDatabase();
};
