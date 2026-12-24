import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findStaleQuestions } from '@/server/content/freshness';
import {
    checkContent,
    contentDirectory,
    contentRoot,
    parseContent,
    readContentFiles,
} from '@/server/content/load-content';
import type { ContentFiles, SourcesLock } from '@/server/content/schemas';
import type { ValidationError } from '@/server/content/validate';
import { fetchSources } from './fetch-sources';
import { hashSection, sectionize } from './sections';

const USER_AGENT = 'aws-learning-platform-content-check/0.1 (+https://github.com/devcisne/aws-learning-platform)';

// Downloaded AWS pages; kept out of Git, only their section hashes are committed.
const CACHE_DIR = join(contentRoot(), '.cache');
const LOCK_PATH = join(contentDirectory(), 'sources.lock.json');

const cachePath = (sourceId: string): string => join(CACHE_DIR, `${sourceId}.md`);

// Stable key order keeps lock-file diffs limited to real content changes.
const writeLock = (path: string, lock: SourcesLock): void => {
    const sorted = Object.fromEntries(Object.entries(lock).sort(([left], [right]) => (left < right ? -1 : 1)));
    writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`);
};

const printErrors = (errors: ValidationError[]): void => {
    for (const error of errors) console.log(`${error.subject}\t${error.rule}\t${error.detail}`);
};

// Fetch and check only need well-formed files, not valid questions, so they can repair a broken bank.
const parseOrReport = (): ContentFiles | null => {
    const parsed = parseContent(readContentFiles());
    if (parsed.ok) return parsed.value;
    printErrors(parsed.errors);
    console.log(`${parsed.errors.length} problem(s) in the content files`);
    return null;
};

const commands: Record<string, (args: string[]) => number | Promise<number>> = {
    // Refresh the local cache and the committed lock file from AWS.
    fetch: async () => {
        const content = parseOrReport();
        if (!content) return 1;
        mkdirSync(CACHE_DIR, { recursive: true });

        const result = await fetchSources({
            sources: content.sources,
            lock: content.lock,
            guide: { url: content.blueprint.guide.url, sha256: content.blueprint.guide.sha256 },
            fetchImpl: fetch,
            sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
            now: () => Date.now(),
            hasCache: (sourceId) => existsSync(cachePath(sourceId)),
            writeCache: (sourceId, text) => {
                writeFileSync(cachePath(sourceId), text);
            },
            userAgent: USER_AGENT,
        });

        writeLock(LOCK_PATH, result.lock);
        for (const entry of result.results) {
            console.log(
                `${entry.status.padEnd(9)} ${entry.sourceId}${entry.httpStatus ? `  HTTP ${entry.httpStatus}` : ''}${entry.detail ? `  ${entry.detail}` : ''}`,
            );
        }
        if (result.guide) {
            const note = result.guide.status === 'changed' ? '  exam guide changed: review blueprint.json' : '';
            console.log(
                `${result.guide.status.padEnd(9)} exam-guide${result.guide.detail ? `  ${result.guide.detail}` : ''}${note}`,
            );
        }
        return result.ok ? 0 : 1;
    },

    // Print a cached source's anchors and section hashes, for writing question citations.
    hashes: ([sourceId]) => {
        if (!sourceId || !existsSync(cachePath(sourceId))) {
            console.error(
                `Usage: content:hashes <sourceId>  (run content:fetch first; no cache for "${sourceId ?? ''}")`,
            );
            return 1;
        }
        for (const section of sectionize(readFileSync(cachePath(sourceId), 'utf8'))) {
            const heading = (section.text.split('\n')[0] ?? '').replace(/^#+\s*/, '');
            console.log(`${section.anchor}\t${hashSection(section.text)}\t${heading.slice(0, 70)}`);
        }
        return 0;
    },

    validate: () => {
        const check = checkContent(readContentFiles());
        if (check.valid) {
            console.log(`${check.content.questions.length} questions valid`);
            return 0;
        }
        printErrors(check.errors);
        const scope = check.content ? `${check.content.questions.length} questions` : 'the content files';
        console.log(`${check.errors.length} problem(s) in ${scope}`);
        return 1;
    },

    // Lists questions whose cited documentation sections changed since they were written.
    check: () => {
        const content = parseOrReport();
        if (!content) return 1;

        const stale = findStaleQuestions(content.questions, content.lock);
        for (const citation of stale) {
            console.log(`${citation.key}\t${citation.sourceId}#${citation.anchor}\t(${citation.reason})`);
        }
        const staleKeys = new Set(stale.map((citation) => citation.key)).size;
        console.log(
            staleKeys
                ? `${staleKeys} of ${content.questions.length} questions need review`
                : `All ${content.questions.length} questions match current sources`,
        );
        return stale.length ? 1 : 0;
    },
};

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
        console.error('[question-bank]', error);
        process.exit(1);
    });
