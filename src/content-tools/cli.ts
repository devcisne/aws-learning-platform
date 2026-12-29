import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentDirectory, contentRoot, readContentFiles } from '@/server/content/load-content';
import { createCommands } from './commands';

const USER_AGENT = 'aws-learning-platform-content-check/0.1 (+https://github.com/devcisne/aws-learning-platform)';

const CACHE_DIR = join(contentRoot(), '.cache');
const LOCK_PATH = join(contentDirectory(), 'sources.lock.json');
const LESSONS_LOCK_PATH = join(contentDirectory(), 'lessons.lock.json');

const cachePath = (sourceId: string): string => join(CACHE_DIR, `${sourceId}.md`);

const sortedByKey = <Value>(record: Record<string, Value>): Record<string, Value> =>
    Object.fromEntries(Object.entries(record).sort(([left], [right]) => (left < right ? -1 : 1)));

// Stable key order keeps lock-file diffs limited to real content changes.
const writeSortedJson = (path: string, record: Record<string, unknown>): void => {
    writeFileSync(path, `${JSON.stringify(sortedByKey(record), null, 2)}\n`);
};

const commands = createCommands({
    readFiles: () => readContentFiles(),
    fetchImpl: fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    userAgent: USER_AGENT,
    cache: {
        prepare: () => {
            mkdirSync(CACHE_DIR, { recursive: true });
        },
        has: (sourceId) => existsSync(cachePath(sourceId)),
        read: (sourceId) => readFileSync(cachePath(sourceId), 'utf8'),
        write: (sourceId, text) => {
            writeFileSync(cachePath(sourceId), text);
        },
    },
    writeLock: (lock) => {
        writeSortedJson(LOCK_PATH, lock);
    },
    writeLessonsLock: (lock) => {
        const entries = Object.entries(lock).map(([lessonId, pages]) => [lessonId, sortedByKey(pages)] as const);
        writeSortedJson(LESSONS_LOCK_PATH, Object.fromEntries(entries));
    },
});

const [commandName, ...args] = process.argv.slice(2);
const command = commandName !== undefined && Object.hasOwn(commands, commandName) ? commands[commandName] : undefined;

if (!command) {
    console.error(`Usage: cli.ts <${Object.keys(commands).join('|')}> [args]`);
    process.exit(1);
}

const run = async (): Promise<number> => command(args);

run()
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
        console.error(error);
        process.exit(1);
    });
