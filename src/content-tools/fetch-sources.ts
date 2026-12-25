import { createHash } from 'node:crypto';
import type { SourceEntry, SourceLockEntry, SourcesLock } from '@/server/content/schemas';
import { sectionHashes } from './sections';

export const MIN_REQUEST_INTERVAL_MS = 1000;

export type FetchSourcesOptions = {
    sources: SourceEntry[];
    lock: SourcesLock;
    guide?: { url: string; sha256: string };
    fetchImpl: typeof fetch;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
    hasCache: (sourceId: string) => boolean;
    writeCache: (sourceId: string, text: string) => void;
    userAgent: string;
    minIntervalMs?: number;
};

export type SourceFetchResult = {
    sourceId: string;
    status: 'updated' | 'unchanged' | 'skipped' | 'failed';
    httpStatus?: number;
    detail?: string;
};

export type GuideFetchResult = {
    status: 'unchanged' | 'changed' | 'skipped' | 'failed';
    sha256?: string;
    detail?: string;
};

// Why a URL was not requested.
type RobotsRefusal = { status: 'failed' | 'skipped'; detail: string };

export type FetchSourcesResult = {
    lock: SourcesLock;
    results: SourceFetchResult[];
    guide?: GuideFetchResult;
    ok: boolean;
};

// Only the `User-agent: *` group's Disallow prefixes; enough for docs.aws.amazon.com.
const parseRobotsDisallows = (robots: string): string[] => {
    const disallows: string[] = [];
    let inWildcardGroup = false;

    for (const rawLine of robots.split('\n')) {
        const line = rawLine.replace(/#.*/, '').trim();
        const [field = '', ...rest] = line.split(':');
        const value = rest.join(':').trim();

        if (/^user-agent$/i.test(field)) inWildcardGroup = value === '*';
        else if (inWildcardGroup && /^disallow$/i.test(field) && value) disallows.push(value);
    }

    return disallows;
};

const sameSections = (left: Record<string, string>, right: Record<string, string>): boolean =>
    JSON.stringify(Object.entries(left).sort()) === JSON.stringify(Object.entries(right).sort());

// Polite, sequential fetcher: identifies itself, spaces requests, honours robots.txt and ETags.
// A failed source keeps its previous lock entry so a transient error never erases known hashes.
export const fetchSources = async (options: FetchSourcesOptions): Promise<FetchSourcesResult> => {
    const minIntervalMs = options.minIntervalMs ?? MIN_REQUEST_INTERVAL_MS;
    const lock: SourcesLock = { ...options.lock };
    const results: SourceFetchResult[] = [];
    const disallowsByHost = new Map<string, string[] | null>();
    let lastRequestAt: number | null = null;

    const request = async (url: string, headers: Record<string, string> = {}): Promise<Response> => {
        if (lastRequestAt !== null) {
            const wait = minIntervalMs - (options.now() - lastRequestAt);
            if (wait > 0) await options.sleep(wait);
        }
        lastRequestAt = options.now();
        return options.fetchImpl(url, { headers: { 'user-agent': options.userAgent, ...headers } });
    };

    // null means robots.txt could not be read (5xx/network): treat the host as off-limits for this run.
    const getDisallows = async (url: URL): Promise<string[] | null> => {
        if (!disallowsByHost.has(url.host)) {
            try {
                const response = await request(`${url.protocol}//${url.host}/robots.txt`);
                if (response.ok) disallowsByHost.set(url.host, parseRobotsDisallows(await response.text()));
                else disallowsByHost.set(url.host, response.status < 500 ? [] : null);
            } catch {
                disallowsByHost.set(url.host, null);
            }
        }
        return disallowsByHost.get(url.host) ?? null;
    };

    // The one rule for every URL this tool requests, sources and exam guide alike: why it must not be requested, or
    // null when it may be.
    const robotsRefusal = async (url: URL): Promise<RobotsRefusal | null> => {
        const disallows = await getDisallows(url);
        if (disallows === null) return { status: 'failed', detail: 'robots.txt unavailable' };
        if (disallows.some((prefix) => url.pathname.startsWith(prefix))) {
            return { status: 'skipped', detail: 'disallowed by robots.txt' };
        }
        return null;
    };

    for (const source of options.sources) {
        const refusal = await robotsRefusal(new URL(source.url));
        if (refusal) {
            results.push({ sourceId: source.id, ...refusal });
            continue;
        }

        const previous = lock[source.id];
        const conditional: Record<string, string> =
            previous?.etag && options.hasCache(source.id) ? { 'if-none-match': previous.etag } : {};

        try {
            const response = await request(source.url, { accept: 'text/markdown', ...conditional });
            const fetchedAt = new Date(options.now()).toISOString();

            if (response.status === 304 && previous) {
                results.push({ sourceId: source.id, status: 'unchanged', httpStatus: 304 });
                continue;
            }
            if (!response.ok) {
                results.push({ sourceId: source.id, status: 'failed', httpStatus: response.status });
                continue;
            }

            const text = await response.text();
            const sections = sectionHashes(text);
            const contentUnchanged = previous !== undefined && sameSections(previous.sections, sections);
            // fetchedAt marks when the recorded content was fetched, so unchanged pages don't churn the lock.
            const entry: SourceLockEntry = {
                url: source.url,
                fetchedAt: contentUnchanged ? previous.fetchedAt : fetchedAt,
                etag: response.headers.get('etag'),
                lastModified: response.headers.get('last-modified'),
                sections,
            };
            options.writeCache(source.id, text);
            lock[source.id] = entry;
            results.push({
                sourceId: source.id,
                status: contentUnchanged ? 'unchanged' : 'updated',
                httpStatus: response.status,
            });
        } catch (error) {
            results.push({ sourceId: source.id, status: 'failed', detail: String(error) });
        }
    }

    let guide: GuideFetchResult | undefined;
    if (options.guide) {
        try {
            const refusal = await robotsRefusal(new URL(options.guide.url));
            if (refusal) {
                guide = refusal;
            } else {
                const response = await request(options.guide.url);
                if (!response.ok) {
                    guide = { status: 'failed', detail: `HTTP ${response.status}` };
                } else {
                    const sha256 = createHash('sha256')
                        .update(Buffer.from(await response.arrayBuffer()))
                        .digest('hex');
                    guide = { status: sha256 === options.guide.sha256 ? 'unchanged' : 'changed', sha256 };
                }
            }
        } catch (error) {
            guide = { status: 'failed', detail: String(error) };
        }
    }

    // A skipped page is not a failure, for a source or for the guide: the site asked not to be fetched.
    const ok =
        results.every((result) => result.status !== 'failed') &&
        (!guide || guide.status === 'unchanged' || guide.status === 'skipped');
    return { lock, results, guide, ok };
};
