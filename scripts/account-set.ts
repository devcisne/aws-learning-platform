// `pnpm account:set <email>`: creates an account, or sets a new password for an existing one and signs it out
// everywhere. It works while registration is closed, so it is how the first account is made. The password is only
// read from the terminal (without echo, twice) or from piped input, never from an argument, because arguments end
// up in shell history and in the process list.
//
// Piped input holds one answer per line, in the order they are asked: the name (new accounts only), the password,
// and the password again.
import { authDeps } from '@/server/auth/auth-deps';
import { emailSchema } from '@/server/auth/schemas';
import { accountExists, setAccountPassword, type SetAccountOutcome } from '@/server/auth/set-account';
import type { AuthDeps } from '@/server/auth/types';
import { closeAppDatabase } from '@/server/db/app-database';
import { DatabaseNotMigratedError } from '@/server/db/migrate';
import { DomainError } from '@/server/errors';
import { loadProjectEnv } from './load-env';
import { createPrompter, PromptCancelledError, type Prompter } from './terminal';

const USAGE = 'Usage: pnpm account:set <email>\nThe password is asked for, never passed as an argument.';

const describeOutcome = (outcome: SetAccountOutcome): string =>
    outcome.kind === 'created'
        ? `Created the account for ${outcome.user.email}.`
        : `Set a new password for ${outcome.user.email} and ended ${outcome.sessionsEnded} session(s).`;

const run = async (deps: AuthDeps, prompter: Prompter, email: string): Promise<number> => {
    const name = (await accountExists(deps.db, email)) ? undefined : await prompter.ask('Name: ');
    const password = await prompter.ask('Password: ', { hidden: true });
    const repeated = await prompter.ask('Repeat the password: ', { hidden: true });
    if (password !== repeated) {
        console.error('The passwords do not match. Nothing was changed.');
        return 1;
    }
    console.info(describeOutcome(await setAccountPassword(deps, { email, name, password })));
    return 0;
};

const main = async (): Promise<number> => {
    loadProjectEnv();
    const args = process.argv.slice(2);
    if (args.length !== 1) {
        console.error(USAGE);
        return 2;
    }
    // The argument is not repeated back: if someone passed a password here by mistake, it must not be printed.
    const email = emailSchema.safeParse(args[0]);
    if (!email.success) {
        console.error(`The argument is not a valid email address.\n${USAGE}`);
        return 2;
    }

    let deps: AuthDeps;
    try {
        deps = authDeps();
    } catch (error) {
        if (!(error instanceof DatabaseNotMigratedError)) throw error;
        console.error(error.message);
        return 1;
    }

    const prompter = createPrompter(process.stdin, process.stdout);
    // The terminal must leave raw mode on every way out, including a kill signal.
    process.once('exit', prompter.close);
    process.once('SIGTERM', () => process.exit(1));
    process.once('SIGHUP', () => process.exit(1));
    try {
        return await run(deps, prompter, email.data);
    } catch (error) {
        if (error instanceof PromptCancelledError) {
            console.error(error.message);
            return 130;
        }
        if (error instanceof DomainError) {
            console.error(error.message);
            return 1;
        }
        throw error;
    } finally {
        prompter.close();
        closeAppDatabase();
    }
};

// Not a top-level await: the project is not an ES module package, so tsx runs this file as CommonJS.
main().then(
    (exitCode) => {
        process.exitCode = exitCode;
    },
    (error: unknown) => {
        console.error('Unexpected error:', error);
        process.exitCode = 1;
    },
);
