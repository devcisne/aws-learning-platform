// The expected ways a domain operation can fail. Shared by every domain module and by Server Actions, which
// translate them into results. Anything else that is thrown is a bug and is left to propagate.
export type ErrorCode =
    // The input does not satisfy its schema.
    | 'invalid'
    // The target does not exist, or belongs to someone else (the two are indistinguishable on purpose).
    | 'not_found'
    // The change clashes with existing data, for example a second account with one email.
    | 'conflict'
    // There is no valid session.
    | 'signed_out'
    // Login failed. One code for an unknown email and a wrong password, so neither can be told apart.
    | 'invalid_credentials'
    // Registration is switched off by the `ALLOW_SIGNUP` setting.
    | 'signup_disabled';

// `message` is written for the person using the app, so it may be shown as is. It never contains secrets.
export class DomainError extends Error {
    constructor(
        readonly code: ErrorCode,
        message: string,
    ) {
        super(message);
        this.name = 'DomainError';
    }
}
