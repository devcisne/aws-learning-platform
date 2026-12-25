import { render, screen } from '@testing-library/react';
import { act, use, type JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StreamedPanel } from './streamed-panel';

const Working = (): JSX.Element => <p>Panel content</p>;

const Failing = (): JSX.Element => {
    throw new Error('The database is on fire.');
};

const NeverReady = (): JSX.Element => {
    use(new Promise<never>(() => undefined));
    return <p>unreachable</p>;
};

afterEach(() => {
    vi.restoreAllMocks();
});

describe('StreamedPanel', () => {
    it('shows its content', () => {
        render(
            <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                <Working />
            </StreamedPanel>,
        );

        expect(screen.getByText('Panel content')).toBeInTheDocument();
    });

    it('shows the loading label while its content is not ready', async () => {
        await act(async () => {
            render(
                <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                    <NeverReady />
                </StreamedPanel>,
            );
            await Promise.resolve();
        });

        expect(screen.getByRole('status')).toHaveTextContent('Loading your progress...');
    });

    it('shows an error message in place of a failing panel, and leaves the rest of the page as it was', () => {
        // React reports the error it caught in the console.
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        render(
            <main>
                <h1>Study</h1>
                <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                    <Failing />
                </StreamedPanel>
                <StreamedPanel what="your recommendations" loadingLabel="Loading recommendations...">
                    <Working />
                </StreamedPanel>
            </main>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent('We could not load your progress.');
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Study' })).toBeInTheDocument();
        expect(screen.getByText('Panel content')).toBeInTheDocument();
    });

    it('does not show what went wrong, which is for the server log', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        render(
            <StreamedPanel what="your progress" loadingLabel="Loading your progress...">
                <Failing />
            </StreamedPanel>,
        );

        expect(screen.queryByText(/on fire/)).not.toBeInTheDocument();
    });
});
