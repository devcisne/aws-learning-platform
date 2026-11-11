import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
    AuthRefreshSessionEntity,
    DomainEntity,
    ExamEntity,
    ItemEntity,
    LessonEntity,
    QuestionEntity,
    QuestionOptionEntity,
    QuizAttemptAnswerEntity,
    QuizAttemptAnswerOptionEntity,
    QuizAttemptEntity,
    QuizAttemptQuestionEntity,
    TopicEntity,
    UserEntity,
} from '../entities';

// In-memory SQLite with the schema synchronized from entities. Migrations are verified separately.
export const createTestDataSource = async (): Promise<DataSource> => {
    const dataSource = new DataSource({
        type: 'sqlite',
        database: ':memory:',
        entities: [
            AuthRefreshSessionEntity,
            DomainEntity,
            ExamEntity,
            ItemEntity,
            LessonEntity,
            QuestionEntity,
            QuestionOptionEntity,
            QuizAttemptAnswerEntity,
            QuizAttemptAnswerOptionEntity,
            QuizAttemptEntity,
            QuizAttemptQuestionEntity,
            TopicEntity,
            UserEntity,
        ],
        synchronize: true,
        logging: false,
    });

    return dataSource.initialize();
};
