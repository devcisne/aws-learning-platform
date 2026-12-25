import { loadEnvConfig } from '@next/env';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadProjectEnv } from './load-env';

// The loader is replaced so that no .env file has to exist. What is checked is how the scripts call it; the order
// of the files and "variables already set win" are Next.js's own rules, which is the reason for using its loader.
vi.mock('@next/env', () => ({ loadEnvConfig: vi.fn() }));

afterEach(() => {
    vi.mocked(loadEnvConfig).mockClear();
});

describe('loadProjectEnv', () => {
    it('loads the project directory’s env files the way `next start` does, not in development mode', () => {
        loadProjectEnv();

        expect(loadEnvConfig).toHaveBeenCalledTimes(1);
        expect(loadEnvConfig).toHaveBeenCalledWith(process.cwd(), false);
    });

    it('reads the files of the directory it is given', () => {
        loadProjectEnv('/some/project');

        expect(loadEnvConfig).toHaveBeenCalledWith('/some/project', false);
    });
});
