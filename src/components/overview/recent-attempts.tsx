import { use, type JSX } from 'react';
import { AlertBox } from '@/components/alert-box';
import { AttemptRow } from '@/components/attempt-row';
import type { Progress } from '@/server/progress/types';
import type { Loaded } from './loaded';

type RecentAttemptsProps = {
    progress: Promise<Loaded<Progress>>;
};

export const RecentAttempts = ({ progress }: RecentAttemptsProps): JSX.Element => {
    const result = use(progress);
    if (!result.ok) return <AlertBox>We could not load your recent attempts.</AlertBox>;

    const { recentAttempts } = result.data;
    return recentAttempts.length === 0 ? (
        <p className="text-muted">No completed attempts yet.</p>
    ) : (
        <ul>
            {recentAttempts.map((attempt) => (
                <AttemptRow key={attempt.attemptId} attempt={attempt} />
            ))}
        </ul>
    );
};
