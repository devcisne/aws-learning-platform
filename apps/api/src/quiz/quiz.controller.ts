import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthUser, StartQuizAttemptResponseDto } from '@aws-learning-platform/types';
import { QuizService } from './quiz.service';
import { StartQuizAttemptDto } from './dto/start-quiz-attempt.dto';

@Controller('quiz-attempts')
@UseGuards(JwtAuthGuard)
export class QuizController {
    constructor(private readonly quizService: QuizService) { }

    @Post('start')
    startAttempt(
        @CurrentUser() user: AuthUser,
        @Body() dto: StartQuizAttemptDto,
    ): Promise<StartQuizAttemptResponseDto> {
        return this.quizService.startAttempt(user.id, dto);
    }
}
