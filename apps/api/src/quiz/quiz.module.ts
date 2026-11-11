import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
    DomainEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptQuestionEntity,
    TopicEntity,
} from '../entities';
import { AuthModule } from '../auth/auth.module';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';
import { FinishQuizAttemptService } from './services/finish-quiz-attempt.service';
import { GetQuizAttemptService } from './services/get-quiz-attempt.service';
import { QuizAttemptExpiryService } from './services/quiz-attempt-expiry.service';
import { QuizAttemptResultBuilder } from './services/quiz-attempt-result.builder';
import { StartQuizAttemptService } from './services/start-quiz-attempt.service';
import { SubmitQuizAttemptAnswerService } from './services/submit-quiz-attempt-answer.service';

@Module({
    imports: [
        AuthModule,
        TypeOrmModule.forFeature([
            DomainEntity,
            QuizAttemptEntity,
            TopicEntity,
            QuestionEntity,
            QuestionOptionEntity,
            QuizAttemptQuestionEntity,
            QuizAttemptAnswerEntity,
            QuizAttemptAnswerOptionEntity,
        ]),
    ],
    controllers: [QuizController],
    providers: [
        QuizService,
        GetQuizAttemptService,
        StartQuizAttemptService,
        SubmitQuizAttemptAnswerService,
        FinishQuizAttemptService,
        QuizAttemptExpiryService,
        QuizAttemptResultBuilder,
    ],
    exports: [QuizAttemptExpiryService],
})
export class QuizModule { }
