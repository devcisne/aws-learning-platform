import {
    Injectable,
} from '@nestjs/common';
import {
    GetQuizAttemptResponseDto,
    FinishQuizAttemptResponseDto,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import { StartQuizAttemptDto } from './dto/start-quiz-attempt.dto';
import { SubmitQuizAttemptAnswerDto } from './dto/submit-quiz-attempt-answer.dto';
import { FinishQuizAttemptService } from './services/finish-quiz-attempt.service';
import { GetQuizAttemptService } from './services/get-quiz-attempt.service';
import { StartQuizAttemptService } from './services/start-quiz-attempt.service';
import { SubmitQuizAttemptAnswerService } from './services/submit-quiz-attempt-answer.service';

@Injectable()
export class QuizService {
    constructor(
        private readonly getQuizAttemptService: GetQuizAttemptService,
        private readonly startQuizAttemptService: StartQuizAttemptService,
        private readonly submitQuizAttemptAnswerService: SubmitQuizAttemptAnswerService,
        private readonly finishQuizAttemptService: FinishQuizAttemptService,
    ) { }

    async getAttempt(userId: string, attemptId: string): Promise<GetQuizAttemptResponseDto> {
        return this.getQuizAttemptService.execute(userId, attemptId);
    }

    async startAttempt(userId: string, dto: StartQuizAttemptDto): Promise<StartQuizAttemptResponseDto> {
        return this.startQuizAttemptService.execute(userId, dto);
    }

    async submitAnswer(
        userId: string,
        attemptId: string,
        dto: SubmitQuizAttemptAnswerDto,
    ): Promise<SubmitQuizAttemptAnswerResponseDto> {
        return this.submitQuizAttemptAnswerService.execute(userId, attemptId, dto);
    }

    async finishAttempt(userId: string, attemptId: string): Promise<FinishQuizAttemptResponseDto> {
        return this.finishQuizAttemptService.execute(userId, attemptId);
    }
}
