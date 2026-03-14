import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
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

@Module({
    imports: [
        AuthModule,
        TypeOrmModule.forFeature([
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
    providers: [QuizService],
})
export class QuizModule { }
