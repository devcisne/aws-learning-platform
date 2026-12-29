// Creates the temporary database of a test run and its account, with the same commands a person would use.
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { TEST_ACCOUNT } from './test-account';

// Without it the commands would fall back to the real database.
z.string({ error: 'DATABASE_PATH must point to a temporary database. Run `pnpm test:e2e`.' })
    .min(1)
    .parse(process.env.DATABASE_PATH);

const { name, email, password } = TEST_ACCOUNT;

execFileSync('pnpm', ['db:migrate'], { stdio: 'inherit' });
execFileSync('pnpm', ['account:set', email], {
    input: `${name}\n${password}\n${password}\n`,
    stdio: ['pipe', 'inherit', 'inherit'],
});
