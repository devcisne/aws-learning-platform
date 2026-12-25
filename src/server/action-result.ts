import { DomainError, type ErrorCode } from './errors';

// What every Server Action returns, because Next.js hides the message of a thrown error in production.
// Unexpected errors are not part of it: they still throw.
export type ActionFailure = { ok: false; code: ErrorCode; message: string };
export type ActionResult<Data = undefined> = { ok: true; data: Data } | ActionFailure;

// Runs the domain operation of an action and turns its expected failures into a result. Everything else is a bug
// and is rethrown, including the error that `redirect()` throws to navigate, so call `redirect()` after this, never
// inside the operation.
export const toActionResult = async <Data>(operation: () => Promise<Data>): Promise<ActionResult<Data>> => {
    try {
        return { ok: true, data: await operation() };
    } catch (error) {
        if (error instanceof DomainError) return { ok: false, code: error.code, message: error.message };
        throw error;
    }
};
