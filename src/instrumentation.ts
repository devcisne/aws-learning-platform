// Runs once when the server starts. The content check reads files, so it only runs in Node.js. It is skipped
// during `next build`: exiting from inside the build would hide the content errors among build output, and
// the build is guarded by the content tests that `pnpm check` runs before it.
export const register = async (): Promise<void> => {
    if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;

    const { initializeCatalog } = await import('./server/content/current-catalog');
    initializeCatalog();
};
