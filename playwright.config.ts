import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;

// Every worker loads this file again and inherits the environment, so the directory is only made the first time.
const databaseDirectory = (process.env.E2E_DATABASE_DIRECTORY ??= mkdtempSync(path.join(tmpdir(), 'aws-e2e-')));

export default defineConfig({
    testDir: './e2e',
    globalTeardown: './e2e/global-teardown.ts',
    // The tests share one account and its history, so they run one at a time.
    workers: 1,
    retries: 0,
    forbidOnly: process.env.CI !== undefined,
    reporter: 'list',
    use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
    projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
    webServer: {
        // The server refuses to start on a database that is not migrated, so it is prepared first, in the same command.
        command: `pnpm exec tsx e2e/prepare-database.ts && pnpm build && pnpm exec next start -p ${PORT}`,
        url: BASE_URL,
        // A server that is already running could be using the real database.
        reuseExistingServer: false,
        timeout: 180_000,
        // Variables set here win over .env files.
        env: { DATABASE_PATH: path.join(databaseDirectory, 'e2e.sqlite'), ALLOW_SIGNUP: 'false' },
    },
});
