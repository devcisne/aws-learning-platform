import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    // Next compiles JSX with the automatic runtime; match it so components need no React import.
    esbuild: { jsx: 'automatic' },
    resolve: {
        alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: ['./src/setupTests.ts'],
        include: ['src/**/*.{spec,test}.{ts,tsx}'],
        coverage: { provider: 'v8' },
    },
});
