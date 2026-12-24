import 'reflect-metadata';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DVA_C02_TOPIC_SLUGS } from '../seeds/dva-c02.seed';
import { fetchSources } from './fetch-sources';
import { findStaleQuestions } from './freshness';
import { CACHE_DIR, contentPaths, loadQuestionBankContent } from './load-content';
import { sectionize, hashSection } from './sections';
import { SourcesLock } from './types';
import { validateBank } from './validate';

const USER_AGENT = 'aws-learning-platform-content-check/0.1 (+https://github.com/devcisne/aws-learning-platform)';

const cachePath = (sourceId: string): string => join(CACHE_DIR, `${sourceId}.md`);

// Stable key order keeps lock-file diffs limited to real content changes.
const writeLock = (path: string, lock: SourcesLock): void => {
    const sorted = Object.fromEntries(Object.keys(lock).sort().map((id) => [id, lock[id]]));
    writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`);
};

const commands: Record<string, (args: string[]) => Promise<number>> = {
    // Refresh the local cache and the committed lock file from AWS.
    fetch: async () => {
        const content = loadQuestionBankContent();
        mkdirSync(CACHE_DIR, { recursive: true });

        const result = await fetchSources({
            sources: content.sources,
            lock: content.lock,
            guide: { url: content.blueprint.guide.url, sha256: content.blueprint.guide.sha256 },
            fetchImpl: fetch,
            sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
            now: () => Date.now(),
            hasCache: (sourceId) => existsSync(cachePath(sourceId)),
            writeCache: (sourceId, text) => writeFileSync(cachePath(sourceId), text),
            userAgent: USER_AGENT,
        });

        writeLock(contentPaths().lock, result.lock);
        for (const entry of result.results) {
            console.log(`${entry.status.padEnd(9)} ${entry.sourceId}${entry.httpStatus ? `  HTTP ${entry.httpStatus}` : ''}${entry.detail ? `  ${entry.detail}` : ''}`);
        }
        if (result.guide) {
            const note = result.guide.status === 'changed' ? '  exam guide changed: review blueprint.json' : '';
            console.log(`${result.guide.status.padEnd(9)} exam-guide${result.guide.detail ? `  ${result.guide.detail}` : ''}${note}`);
        }
        return result.ok ? 0 : 1;
    },

    // Print a cached source's anchors and section hashes, for writing question citations.
    hashes: async ([sourceId]) => {
        if (!sourceId || !existsSync(cachePath(sourceId))) {
            console.error(`Usage: content:hashes <sourceId>  (run content:fetch first; no cache for "${sourceId ?? ''}")`);
            return 1;
        }
        for (const section of sectionize(readFileSync(cachePath(sourceId), 'utf8'))) {
            const heading = section.text.split('\n')[0].replace(/^#+\s*/, '');
            console.log(`${section.anchor}\t${hashSection(section.text)}\t${heading.slice(0, 70)}`);
        }
        return 0;
    },
};

const runValidation = (): number => {
    const content = loadQuestionBankContent();
    const errors = validateBank({ ...content, topicSlugs: DVA_C02_TOPIC_SLUGS });
    for (const error of errors) console.log(`${error.key}\t${error.rule}\t${error.detail}`);
    console.log(errors.length ? `${errors.length} problem(s) in ${content.questions.length} questions` : `${content.questions.length} questions valid`);
    return errors.length ? 1 : 0;
};

commands.validate = async () => runValidation();

// Lists questions whose cited documentation sections changed since they were written.
commands.check = async () => {
    const content = loadQuestionBankContent();
    const stale = findStaleQuestions(content.questions, content.lock);
    for (const citation of stale) console.log(`${citation.key}\t${citation.sourceId}#${citation.anchor}\t(${citation.reason})`);
    const staleKeys = new Set(stale.map((citation) => citation.key)).size;
    console.log(staleKeys ? `${staleKeys} of ${content.questions.length} questions need review` : `All ${content.questions.length} questions match current sources`);
    return stale.length ? 1 : 0;
};

const [commandName, ...args] = process.argv.slice(2);
const command = commandName ? commands[commandName] : undefined;

if (!command) {
    console.error(`Usage: cli.ts <${Object.keys(commands).join('|')}> [args]`);
    process.exit(1);
}

command(args)
    .then((code) => process.exit(code))
    .catch((error) => {
        console.error('[question-bank]', error);
        process.exit(1);
    });
