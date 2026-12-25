// Reading answers for a command-line script, from a terminal (without echoing secrets) or from piped input.
// Streams are passed in so this can be tested without a real terminal.

export type PromptInput = NodeJS.ReadableStream & { isTTY?: boolean; setRawMode?: (mode: boolean) => unknown };
export type PromptOutput = { write: (text: string) => unknown };

export type Prompter = {
    // Piped input prints nothing and just reads the next line, so scripts can be driven by other programs.
    ask: (question: string, options?: { hidden?: boolean }) => Promise<string>;
    // Gives the terminal back. Safe to call more than once.
    close: () => void;
};

export class PromptCancelledError extends Error {
    constructor(message = 'Cancelled.') {
        super(message);
        this.name = 'PromptCancelledError';
    }
}

const ESCAPE = '\u001b';
const CTRL_C = '\u0003';
const CTRL_D = '\u0004';
const BACKSPACE = '\u007f';
const ERASE = '\b \b';

const isEscapeSequenceEnd = (character: string): boolean => /[A-Za-z~]/.test(character);

// On a terminal the script switches it to raw mode and echoes by itself, because the terminal's own echo cannot
// be turned off for one question. Raw mode outlives the process if it is not undone, so `close` must run on every
// way out. In raw mode Ctrl+C is an ordinary character instead of a signal, so it is handled here.
export const createPrompter = (input: PromptInput, output: PromptOutput): Prompter => {
    const { setRawMode } = input;
    const interactive = input.isTTY === true && setRawMode !== undefined;
    const pending: string[] = [];
    let ended = false;
    let closed = false;
    let insideEscapeSequence = false;
    let wake: (() => void) | undefined;

    const onData = (chunk: string | Buffer): void => {
        for (const character of chunk.toString()) {
            // Arrow keys and the like arrive as escape sequences. They are not part of a password.
            if (interactive && insideEscapeSequence) {
                insideEscapeSequence = !isEscapeSequenceEnd(character);
            } else if (interactive && character === ESCAPE) {
                insideEscapeSequence = true;
            } else {
                pending.push(character);
            }
        }
        wake?.();
    };
    const onEnd = (): void => {
        ended = true;
        wake?.();
    };

    input.setEncoding('utf8');
    input.on('data', onData);
    input.on('end', onEnd);
    if (interactive) setRawMode.call(input, true);
    input.resume();

    const nextCharacter = async (): Promise<string | undefined> => {
        while (pending.length === 0) {
            if (ended) return undefined;
            await new Promise<void>((resolve) => {
                wake = resolve;
            });
        }
        return pending.shift();
    };

    const ask: Prompter['ask'] = async (question, { hidden = false } = {}) => {
        if (interactive) output.write(question);
        const typed: string[] = [];
        for (;;) {
            const character = await nextCharacter();
            if (character === undefined) {
                if (typed.length === 0)
                    throw new PromptCancelledError('The input ended before every answer was given.');
                return typed.join('');
            }
            if (character === '\n' || (interactive && character === '\r')) {
                if (interactive) output.write('\n');
                return typed.join('');
            }
            if (interactive && (character === CTRL_C || (character === CTRL_D && typed.length === 0))) {
                output.write('\n');
                throw new PromptCancelledError();
            }
            if (interactive && (character === BACKSPACE || character === '\b')) {
                if (typed.pop() !== undefined && !hidden) output.write(ERASE);
            } else if (character >= ' ' && character !== BACKSPACE) {
                typed.push(character);
                if (interactive && !hidden) output.write(character);
            }
        }
    };

    const close = (): void => {
        if (closed) return;
        closed = true;
        input.off('data', onData);
        input.off('end', onEnd);
        if (interactive) setRawMode.call(input, false);
        input.pause();
    };

    return { ask, close };
};
