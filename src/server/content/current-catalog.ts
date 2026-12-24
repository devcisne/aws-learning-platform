import 'server-only';
import { globalSlot } from '../global-slot';
import { buildCatalog, type Catalog } from './catalog';
import { findStaleQuestions, type StaleCitation } from './freshness';
import { checkContent, readContentFiles, type ContentFileTexts } from './load-content';
import type { ValidationError } from './validate';

export type CatalogLoad =
    | { ok: true; catalog: Catalog; stale: StaleCitation[] }
    | { ok: false; errors: ValidationError[] };

// Stale questions are reported but still usable: only the owner can refresh them from the documentation.
export const loadCatalog = (files: ContentFileTexts): CatalogLoad => {
    const check = checkContent(files);
    if (!check.valid) return { ok: false, errors: check.errors };
    return {
        ok: true,
        catalog: buildCatalog(check.content),
        stale: findStaleQuestions(check.content.questions, check.content.lock),
    };
};

export const describeErrors = (errors: readonly ValidationError[]): string =>
    errors.map((error) => `  ${error.subject}\t${error.rule}\t${error.detail}`).join('\n');

const catalogSlot = globalSlot<Catalog>('aws-learning-platform.catalog');

// Called once when the server starts: refuses to start on invalid content, so mistakes surface at deploy
// time instead of on a request.
export const initializeCatalog = (): void => {
    const loaded = loadCatalog(readContentFiles());
    if (!loaded.ok) {
        console.error(
            `Content is invalid (${loaded.errors.length} problem(s)); not starting.\n${describeErrors(loaded.errors)}`,
        );
        process.exit(1);
    }

    catalogSlot.set(loaded.catalog);
    console.info(`Content loaded: ${loaded.catalog.questions.length} questions.`);
    if (loaded.stale.length > 0) {
        const staleQuestions = new Set(loaded.stale.map((citation) => citation.key)).size;
        console.warn(`${staleQuestions} question(s) cite documentation that changed; run pnpm content:check.`);
    }
};

// Requests use the catalog loaded at startup. Loading here covers `next dev`, where code reloads, and any
// process that did not run the startup hook.
export const getCatalog = (): Catalog => {
    const existing = catalogSlot.get();
    if (existing) return existing;

    const loaded = loadCatalog(readContentFiles());
    if (!loaded.ok) throw new Error(`Content is invalid:\n${describeErrors(loaded.errors)}`);
    catalogSlot.set(loaded.catalog);
    return loaded.catalog;
};
