import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionFailure } from '@/server/action-result';
import type { TopicChoiceDto } from '@/server/quiz/dto';
import type { StartAttemptInput } from '@/server/quiz/schemas';

const startQuiz = vi.hoisted(() => vi.fn<(input: StartAttemptInput) => Promise<ActionFailure>>());
const replace = vi.hoisted(() => vi.fn<(path: string) => void>());
vi.mock('../actions', () => ({ startQuiz }));
vi.mock('next/navigation', () => ({
    useRouter: () => ({ replace }),
    unstable_rethrow: (error: unknown) => {
        throw error;
    },
}));

const { QuizStartClient } = await import('./quiz-start-client');

const TOPICS: TopicChoiceDto[] = [
    { slug: 'empty', title: 'Empty topic', domainTitle: 'Domain A', hasQuestions: false },
    { slug: 'lambda', title: 'Lambda', domainTitle: 'Domain A', hasQuestions: true },
    { slug: 's3', title: 'S3', domainTitle: 'Domain B', hasQuestions: true },
];
const EMPTY_TOPIC: TopicChoiceDto = TOPICS[0] ?? { slug: '', title: '', domainTitle: '', hasQuestions: false };
const PRESET = { mode: 'topic', topicSlug: 'lambda' } as const;

// What the page builds on the server and hands over.
const AUTH_BAR = <p>Signed in as Ada</p>;

const limit = (): HTMLInputElement => screen.getByLabelText<HTMLInputElement>('Question limit');
const chooseMode = (mode: string): void => {
    fireEvent.change(screen.getByLabelText('Mode'), { target: { value: mode } });
};
const submit = (): void => {
    fireEvent.click(screen.getByRole('button', { name: /^Start/ }));
};

beforeEach(() => {
    startQuiz.mockReset();
    replace.mockReset();
});

describe('QuizStartClient', () => {
    it('starts with 10 questions', () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        expect(limit().value).toBe('10');
    });

    it('defaults to 65 questions when exam mode is chosen', async () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        chooseMode('exam');

        await waitFor(() => expect(limit().value).toBe('65'));
    });

    it('restores 10 questions when leaving exam mode with the exam default', async () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        chooseMode('exam');
        await waitFor(() => expect(limit().value).toBe('65'));
        chooseMode('mixed');

        await waitFor(() => expect(limit().value).toBe('10'));
    });

    it('keeps a custom count when leaving exam mode', async () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        chooseMode('exam');
        await waitFor(() => expect(limit().value).toBe('65'));
        fireEvent.change(limit(), { target: { value: '20' } });
        chooseMode('mixed');

        await waitFor(() => expect(limit().value).toBe('20'));
    });

    it('preselects the topic of the preset', () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={{ mode: 'topic', topicSlug: 's3' }} />);

        expect(screen.getByLabelText('Topic')).toHaveValue('s3');
    });

    it('opens in the mode of the preset with the matching count', () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={{ mode: 'exam', topicSlug: 'lambda' }} />);

        expect(screen.getByLabelText('Mode')).toHaveValue('exam');
        expect(limit().value).toBe('65');
        expect(screen.queryByLabelText('Topic')).not.toBeInTheDocument();
    });

    it('shows a topic without questions as disabled and says why', () => {
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        expect(screen.getByRole('option', { name: 'Empty topic (no questions yet)' })).toBeDisabled();
        expect(screen.getByRole('option', { name: 'Lambda' })).toBeEnabled();
        expect(screen.getByLabelText('Topic')).toHaveAccessibleDescription(/no questions yet/);
    });

    it('cannot start a topic quiz when no topic has questions', () => {
        render(
            <QuizStartClient
                authBar={AUTH_BAR}
                topics={[EMPTY_TOPIC]}
                preset={{ mode: 'topic', topicSlug: undefined }}
            />,
        );

        expect(screen.getByRole('button', { name: 'Start quiz' })).toBeDisabled();
        expect(screen.getByLabelText('Topic')).toHaveAccessibleDescription(/cannot be started/);
    });

    it('sends the chosen topic and count to the action', async () => {
        startQuiz.mockResolvedValue({ ok: false, code: 'not_found', message: 'x' });
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 's3' } });
        fireEvent.change(limit(), { target: { value: '5' } });
        submit();

        await waitFor(() => expect(startQuiz).toHaveBeenCalledWith({ mode: 'topic', topicSlug: 's3', limit: 5 }));
    });

    it('sends no topic for a mixed quiz', async () => {
        startQuiz.mockResolvedValue({ ok: false, code: 'not_found', message: 'x' });
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        chooseMode('mixed');
        await waitFor(() => expect(limit().value).toBe('10'));
        submit();

        await waitFor(() => expect(startQuiz).toHaveBeenCalledWith({ mode: 'mixed', topicSlug: undefined, limit: 10 }));
    });

    it('shows the message of a refusal', async () => {
        startQuiz.mockResolvedValue({ ok: false, code: 'invalid', message: 'There are no questions for that topic.' });
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        submit();

        expect(await screen.findByRole('alert')).toHaveTextContent('There are no questions for that topic.');
    });

    it('sends a signed-out user to the login page', async () => {
        startQuiz.mockResolvedValue({ ok: false, code: 'signed_out', message: 'Log in first.' });
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        submit();

        await waitFor(() => expect(replace).toHaveBeenCalledWith('/auth/login'));
    });

    it('cannot be submitted twice while the action runs', async () => {
        startQuiz.mockReturnValue(new Promise<ActionFailure>(() => undefined));
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        submit();

        const button = await screen.findByRole('button', { name: 'Starting...' });
        expect(button).toBeDisabled();
        fireEvent.click(button);
        expect(startQuiz).toHaveBeenCalledTimes(1);
    });

    it('sends a count out of range as the nearest bound', async () => {
        startQuiz.mockResolvedValue({ ok: false, code: 'not_found', message: 'x' });
        render(<QuizStartClient authBar={AUTH_BAR} topics={TOPICS} preset={PRESET} />);

        fireEvent.change(limit(), { target: { value: '500' } });
        submit();
        await waitFor(() => expect(startQuiz).toHaveBeenCalledWith(expect.objectContaining({ limit: 65 })));
    });
});
