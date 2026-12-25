import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (relativePath: string): string => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
    // Next compiles JSX with the automatic runtime; match it so components need no React import.
    esbuild: { jsx: 'automatic' },
    resolve: {
        alias: {
            '@': fromRoot('./src'),
            'server-only': fromRoot('./src/test/server-only-stub.ts'),
        },
    },
    test: {
        globals: true,
        coverage: { provider: 'v8' },
        projects: [
            {
                extends: true,
                test: {
                    name: 'server',
                    environment: 'node',
                    include: [
                        'src/server/**/*.{spec,test}.ts',
                        'src/content-tools/**/*.{spec,test}.ts',
                        'scripts/**/*.{spec,test}.ts',
                    ],
                },
            },
            {
                extends: true,
                test: {
                    name: 'components',
                    environment: 'jsdom',
                    setupFiles: ['./src/setupTests.ts'],
                    include: ['src/**/*.{spec,test}.{ts,tsx}'],
                    exclude: ['src/server/**', 'src/content-tools/**'],
                },
            },
        ],
    },
});
