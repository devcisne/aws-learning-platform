import { rmSync } from 'node:fs';

const removeDatabase = (): void => {
    const directory = process.env.E2E_DATABASE_DIRECTORY;
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
};

export default removeDatabase;
