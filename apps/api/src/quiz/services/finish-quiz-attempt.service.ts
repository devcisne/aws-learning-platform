import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FinishQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { Repository } from 'typeorm';
import { QuizAttemptEntity } from '../../entities';
import { QuizAttemptExpiryService } from './quiz-attempt-expiry.service';
import { QuizAttemptResultBuilder } from './quiz-attempt-result.builder';

@Injectable()
export class FinishQuizAttemptService {
    constructor(
        @InjectRepository(QuizAttemptEntity)
        private readonly quizAttemptRepository: Repository<QuizAttemptEntity>,
        private readonly quizAttemptExpiryService: QuizAttemptExpiryService,
        private readonly quizAttemptResultBuilder: QuizAttemptResultBuilder,
    ) { }

    async execute(userId: string, attemptId: string): Promise<FinishQuizAttemptResponseDto> {
        const attempt = await this.quizAttemptRepository.findOne({
            where: { id: attemptId, userId },
        });

        if (!attempt) {
            throw new NotFoundException(`Quiz attempt ${attemptId} not found`);
        }

        if (attempt.status !== 'in_progress') {
            throw new ConflictException('Quiz attempt is already completed');
        }

        // An exam past its deadline ends as `expired` here rather than being rejected.
        const finalized = await this.quizAttemptExpiryService.finalizeIfExpired(attempt);
        if (finalized.status === 'completed') {
            return this.quizAttemptResultBuilder.build(finalized);
        }

        // The grace window only exists to accept in-flight answers; finishing at or after the
        // deadline (e.g. the client's auto-finish at zero) still ends the exam as expired.
        const now = new Date();
        const reachedDeadline = attempt.mode === 'exam'
            && attempt.expiresAt !== null
            && now.getTime() >= attempt.expiresAt.getTime();

        const { affected } = await this.quizAttemptRepository.update(
            { id: attempt.id, status: 'in_progress' },
            reachedDeadline
                ? { status: 'completed', finishReason: 'expired', finishedAt: attempt.expiresAt }
                : { status: 'completed', finishReason: 'manual', finishedAt: now },
        );

        if (!affected) {
            throw new ConflictException('Quiz attempt is already completed');
        }

        return this.quizAttemptResultBuilder.build(
            await this.quizAttemptRepository.findOneByOrFail({ id: attempt.id }),
        );
    }
}
