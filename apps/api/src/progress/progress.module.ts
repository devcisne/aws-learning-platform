import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { QuizModule } from '../quiz/quiz.module';
import { QuizAttemptAnswerEntity, QuizAttemptEntity } from '../entities';
import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';

@Module({
    imports: [
        AuthModule,
        QuizModule,
        TypeOrmModule.forFeature([
            QuizAttemptEntity,
            QuizAttemptAnswerEntity,
        ]),
    ],
    controllers: [ProgressController],
    providers: [ProgressService],
    exports: [ProgressService],
})
export class ProgressModule { }
