import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { createPrompter, PromptCancelledError } from './terminal';

const CTRL_C = '\u0003';
const BACKSPACE = '\u007f';

const createOutput = (): { text: () => string; write: (chunk: string) => void } => {
    const written: string[] = [];
    return { text: () => written.join(''), write: (chunk) => void written.push(chunk) };
};

const createTerminalInput = (): PassThrough & { isTTY: true; setRawMode: ReturnType<typeof vi.fn> } =>
    Object.assign(new PassThrough(), { isTTY: true as const, setRawMode: vi.fn() });

describe('piped input', () => {
    it('reads one answer per line, in order, and prints nothing', async () => {
        const input = new PassThrough();
        const output = createOutput();
        const prompter = createPrompter(input, output);

        input.write('Ada Lovelace\r\nfirst password\nsecond\n');

        expect(await prompter.ask('Name: ')).toBe('Ada Lovelace');
        expect(await prompter.ask('Password: ', { hidden: true })).toBe('first password');
        expect(await prompter.ask('Repeat: ', { hidden: true })).toBe('second');
        expect(output.text()).toBe('');
        prompter.close();
    });

    it('takes a last answer that has no newline', async () => {
        const input = new PassThrough();
        const prompter = createPrompter(input, createOutput());

        input.end('only line');

        expect(await prompter.ask('Password: ')).toBe('only line');
        prompter.close();
    });

    it('gives up when the input ends before an answer is given', async () => {
        const input = new PassThrough();
        const prompter = createPrompter(input, createOutput());

        input.end('answer\n');

        expect(await prompter.ask('One: ')).toBe('answer');
        await expect(prompter.ask('Two: ')).rejects.toBeInstanceOf(PromptCancelledError);
        prompter.close();
    });

    it('does not touch the terminal mode', () => {
        const input = Object.assign(new PassThrough(), { isTTY: false, setRawMode: vi.fn() });

        createPrompter(input, createOutput()).close();

        expect(input.setRawMode).not.toHaveBeenCalled();
    });
});

describe('terminal input', () => {
    it('switches to raw mode and restores the terminal when closed, even twice', () => {
        const input = createTerminalInput();

        const prompter = createPrompter(input, createOutput());
        prompter.close();
        prompter.close();

        expect(input.setRawMode.mock.calls).toEqual([[true], [false]]);
    });

    it('does not echo a hidden answer', async () => {
        const input = createTerminalInput();
        const output = createOutput();
        const prompter = createPrompter(input, output);

        const answer = prompter.ask('Password: ', { hidden: true });
        input.write('s3cret pass\r');

        expect(await answer).toBe('s3cret pass');
        expect(output.text()).toBe('Password: \n');
        prompter.close();
    });

    it('echoes a visible answer', async () => {
        const input = createTerminalInput();
        const output = createOutput();
        const prompter = createPrompter(input, output);

        const answer = prompter.ask('Name: ');
        input.write('Ada\r');

        expect(await answer).toBe('Ada');
        expect(output.text()).toBe('Name: Ada\n');
        prompter.close();
    });

    it('lets backspace correct what was typed, and ignores arrow keys', async () => {
        const input = createTerminalInput();
        const prompter = createPrompter(input, createOutput());

        const answer = prompter.ask('Password: ', { hidden: true });
        input.write(`abd${BACKSPACE}c`);
        input.write('\u001b[D\u001b[A');
        input.write('e\r');

        expect(await answer).toBe('abce');
        prompter.close();
    });

    it('keeps what was typed ahead for the next question', async () => {
        const input = createTerminalInput();
        const prompter = createPrompter(input, createOutput());

        input.write('one\rtwo\r');

        expect(await prompter.ask('A: ')).toBe('one');
        expect(await prompter.ask('B: ')).toBe('two');
        prompter.close();
    });

    it('cancels on Ctrl+C, and the terminal can still be restored', async () => {
        const input = createTerminalInput();
        const prompter = createPrompter(input, createOutput());

        const answer = prompter.ask('Password: ', { hidden: true });
        input.write(`abc${CTRL_C}`);

        await expect(answer).rejects.toBeInstanceOf(PromptCancelledError);
        prompter.close();
        expect(input.setRawMode).toHaveBeenLastCalledWith(false);
    });
});
