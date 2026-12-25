import type { AppDatabase } from './connection';

export type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

// The driver is synchronous, so the transaction runs to completion in one go and nothing else can interleave on
// this connection. The function is still asynchronous so callers would not change with another driver. Anything
// asynchronous, such as password hashing, has to happen before it. A failure inside rolls everything back, so work
// that must persist before an error is reported has to return a result instead of throwing.
//   immediate: takes the write lock before the first read, so the checks and the writes that follow them cannot be
//   separated by a write from another connection (or from `pnpm account:set`, which runs beside the server). Use it
//   whenever the reads decide what is written; a read that later upgrades to a write would fail, not wait.
//   deferred: a consistent read, which does not block writers.
export const inTransaction = <Result>(
    db: AppDatabase,
    work: (tx: Transaction) => Result,
    behavior: 'immediate' | 'deferred',
): Promise<Result> => Promise.try(() => db.transaction(work, { behavior }));
