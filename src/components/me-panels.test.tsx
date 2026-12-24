import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeDataState } from '@/lib/use-me-data';
import { useMeProgress, useMeRecommendations } from '@/lib/use-me-data';
import { ProgressDashboardPanel, StudyProgressPanel, StudyRecommendationsPanel } from './me-panels';

vi.mock('@/lib/use-me-data', () => ({ useMeProgress: vi.fn(), useMeRecommendations: vi.fn() }));
vi.mock('./progress-widgets', () => ({
    ProgressWidgets: ({ recentAttemptsLimit }: { recentAttemptsLimit?: number }) => (
        <div data-testid="progress-widgets">limit {recentAttemptsLimit}</div>
    ),
}));
vi.mock('./recommendation-cards', () => ({
    RecommendationCards: () => <div data-testid="recommendation-cards" />,
}));

const progressState = (state: MeDataState<unknown>) => vi.mocked(useMeProgress).mockReturnValue(state as never);
const recommendationsState = (state: MeDataState<unknown>) =>
    vi.mocked(useMeRecommendations).mockReturnValue(state as never);

describe('ProgressDashboardPanel', () => {
    beforeEach(() => vi.mocked(useMeProgress).mockReset());

    it('shows a loading line', () => {
        progressState({ status: 'loading' });
        render(<ProgressDashboardPanel filters={{ recentLimit: 10 }} />);

        expect(screen.getByText(/loading your progress/i)).toBeInTheDocument();
    });

    it('asks a signed-out user to log in', () => {
        progressState({ status: 'signed-out' });
        render(<ProgressDashboardPanel filters={{}} />);

        expect(screen.getByText(/please log in to view your progress/i)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /log in/i })).toHaveAttribute('href', '/auth/login');
    });

    it('shows an error message', () => {
        progressState({ status: 'error', error: 'Failed to load progress (500)' });
        render(<ProgressDashboardPanel filters={{}} />);

        expect(screen.getByRole('alert')).toHaveTextContent('Failed to load progress (500)');
    });

    it('renders the widgets with the filters', () => {
        progressState({ status: 'success', data: {} });
        render(<ProgressDashboardPanel filters={{ mode: 'exam', recentLimit: 7 }} />);

        expect(screen.getByTestId('progress-widgets')).toHaveTextContent('limit 7');
        expect(useMeProgress).toHaveBeenCalledWith({ mode: 'exam', recentLimit: 7 });
    });
});

describe('study panels', () => {
    beforeEach(() => {
        vi.mocked(useMeProgress).mockReset();
        vi.mocked(useMeRecommendations).mockReset();
    });

    it('render nothing for a signed-out user', () => {
        progressState({ status: 'signed-out' });
        recommendationsState({ status: 'signed-out' });
        const { container } = render(
            <>
                <StudyProgressPanel />
                <StudyRecommendationsPanel />
            </>,
        );

        expect(container).toBeEmptyDOMElement();
    });

    it('render progress (last 5 attempts) and recommendations when loaded', () => {
        progressState({ status: 'success', data: {} });
        recommendationsState({ status: 'success', data: {} });
        render(
            <>
                <StudyProgressPanel />
                <StudyRecommendationsPanel />
            </>,
        );

        expect(screen.getByTestId('progress-widgets')).toHaveTextContent('limit 5');
        expect(screen.getByTestId('recommendation-cards')).toBeInTheDocument();
    });

    it('show an error message when recommendations fail', () => {
        progressState({ status: 'loading' });
        recommendationsState({ status: 'error', error: 'Failed to load recommendations (500)' });
        render(
            <>
                <StudyProgressPanel />
                <StudyRecommendationsPanel />
            </>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent('Failed to load recommendations (500)');
        expect(screen.getByText(/loading your progress/i)).toBeInTheDocument();
    });
});
