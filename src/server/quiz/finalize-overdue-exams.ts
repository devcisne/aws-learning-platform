import { and, eq, lt, sql } from 'drizzle-orm';
import { attempts } from '../db/schema';
import { EXAM_DEADLINE_GRACE_MS } from './expiry';
import type { AttemptDeps } from './types';

// Completes every exam of the user that is past its grace window, as expired at its deadline. Progress and
// recommendations call this first, so an abandoned exam counts as completed. Unanswered questions score as
// incorrect without further work. One statement decides and writes, so it is atomic without a transaction of its
// own, and an attempt finished meanwhile does not match it. The indexed (userId, status) columns narrow the rows.
export const finalizeOverdueExams = async ({ db, now }: AttemptDeps, userId: string): Promise<void> => {
    await Promise.try(() =>
        db
            .update(attempts)
            .set({ status: 'completed', finishReason: 'expired', finishedAt: sql`${attempts.expiresAt}` })
            .where(
                and(
                    eq(attempts.userId, userId),
                    eq(attempts.status, 'in_progress'),
                    eq(attempts.mode, 'exam'),
                    lt(attempts.expiresAt, now() - EXAM_DEADLINE_GRACE_MS),
                ),
            )
            .run(),
    );
};
