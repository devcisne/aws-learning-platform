import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
    AuthUser,
    GetQuizAttemptResponseDto,
    FinishQuizAttemptResponseDto,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';
import { QuizService } from './quiz.service';
import { StartQuizAttemptDto } from './dto/start-quiz-attempt.dto';
import { SubmitQuizAttemptAnswerDto } from './dto/submit-quiz-attempt-answer.dto';

@Controller('quiz-attempts')
@UseGuards(JwtAuthGuard)
export class QuizController {
    constructor(private readonly quizService: QuizService) { }

    @Get(':attemptId')
    getAttempt(
        @CurrentUser() user: AuthUser,
        @Param('attemptId', ParseUUIDPipe) attemptId: string,
    ): Promise<GetQuizAttemptResponseDto> {
        return this.quizService.getAttempt(user.id, attemptId);
    }

    @Post('start')
    startAttempt(
        @CurrentUser() user: AuthUser,
        @Body() dto: StartQuizAttemptDto,
    ): Promise<StartQuizAttemptResponseDto> {
        return this.quizService.startAttempt(user.id, dto);
    }

    @Post(':attemptId/answer')
    submitAnswer(
        @CurrentUser() user: AuthUser,
        @Param('attemptId', ParseUUIDPipe) attemptId: string,
        @Body() dto: SubmitQuizAttemptAnswerDto,
    ): Promise<SubmitQuizAttemptAnswerResponseDto> {
        return this.quizService.submitAnswer(user.id, attemptId, dto);
    }

    @Post(':attemptId/finish')
    finishAttempt(
        @CurrentUser() user: AuthUser,
        @Param('attemptId', ParseUUIDPipe) attemptId: string,
    ): Promise<FinishQuizAttemptResponseDto> {
        return this.quizService.finishAttempt(user.id, attemptId);
    }
}
