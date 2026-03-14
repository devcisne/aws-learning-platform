import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { QuestionEntity } from './question.entity';
import { QuizAttemptEntity } from './quiz-attempt.entity';

@Entity('quiz_attempt_questions')
@Index(['attemptId', 'questionId'], { unique: true })
@Index(['attemptId', 'orderIndex'], { unique: true })
export class QuizAttemptQuestionEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    attemptId: string;

    @ManyToOne(() => QuizAttemptEntity, (attempt) => attempt.attemptQuestions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'attemptId' })
    attempt: QuizAttemptEntity;

    @Column()
    questionId: string;

    @ManyToOne(() => QuestionEntity, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'questionId' })
    question: QuestionEntity;

    @Column({ type: 'integer' })
    orderIndex: number;

    @CreateDateColumn()
    createdAt: Date;
}
