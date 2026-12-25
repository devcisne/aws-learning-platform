import type { ErrorCode } from './errors';

// What every Server Action returns, because Next.js hides the message of a thrown error in production.
// Unexpected errors are not part of it: they still throw.
export type ActionFailure = { ok: false; code: ErrorCode; message: string };
export type ActionResult<Data = undefined> = { ok: true; data: Data } | ActionFailure;
