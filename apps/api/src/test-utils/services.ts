import { DataSource } from 'typeorm';
import {
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
} from '../entities';
import { QuizAttemptExpiryService } from '../quiz/services/quiz-attempt-expiry.service';
import { QuizAttemptResultBuilder } from '../quiz/services/quiz-attempt-result.builder';

export const createExpiryService = (dataSource: DataSource): QuizAttemptExpiryService =>
    new QuizAttemptExpiryService(dataSource.getRepository(QuizAttemptEntity));

export const createResultBuilder = (dataSource: DataSource): QuizAttemptResultBuilder =>
    new QuizAttemptResultBuilder(
        dataSource.getRepository(QuizAttemptQuestionEntity),
        dataSource.getRepository(QuestionEntity),
        dataSource.getRepository(QuestionOptionEntity),
        dataSource.getRepository(QuizAttemptAnswerEntity),
        dataSource.getRepository(QuizAttemptAnswerOptionEntity),
    );
