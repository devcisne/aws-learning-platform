import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { QuizAttemptEntity } from '../../entities';
import { EXAM_DEADLINE_GRACE_SECONDS } from '../quiz.constants';

// Expired exam attempts are completed lazily, whenever they are next observed.
// The `status = 'in_progress'` guard makes concurrent finalizers safe: only one transition applies.
@Injectable()
export class QuizAttemptExpiryService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
    ) { }

    isPastDeadline(attempt: QuizAttemptEntity, now: Date = new Date()): boolean {
        return attempt.mode === 'exam'
            && attempt.expiresAt !== null
            && now.getTime() > attempt.expiresAt.getTime() + EXAM_DEADLINE_GRACE_SECONDS * 1000;
    }

    async finalizeIfExpired(attempt: QuizAttemptEntity): Promise<QuizAttemptEntity> {
        if (attempt.status !== 'in_progress' || !this.isPastDeadline(attempt)) {
            return attempt;
        }

        await this.quizAttemptRepository
            .createQueryBuilder()
            .update(QuizAttemptEntity)
            .set({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: () => '"expiresAt"',
            })
            .where({ id: attempt.id, status: 'in_progress' })
            .execute();

        return this.quizAttemptRepository.findOneByOrFail({ id: attempt.id });
    }

    async finalizeExpiredForUser(userId: string): Promise<void> {
        const cutoff = new Date(Date.now() - EXAM_DEADLINE_GRACE_SECONDS * 1000);

        await this.quizAttemptRepository
            .createQueryBuilder()
            .update(QuizAttemptEntity)
            .set({
                status: 'completed',
                finishReason: 'expired',
                finishedAt: () => '"expiresAt"',
            })
            .where({
                userId,
                mode: 'exam',
                status: 'in_progress',
                expiresAt: LessThan(cutoff),
            })
            .execute();
    }
}
