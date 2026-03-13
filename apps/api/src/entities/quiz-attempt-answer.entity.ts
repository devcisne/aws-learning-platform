import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { QuestionEntity } from './question.entity';
import { QuizAttemptEntity } from './quiz-attempt.entity';
import { QuizAttemptAnswerOptionEntity } from './quiz-attempt-answer-option.entity';

@Entity('quiz_attempt_answers')
@Index(['attemptId', 'questionId'], { unique: true })
export class QuizAttemptAnswerEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    attemptId: string;

    @ManyToOne(() => QuizAttemptEntity, (attempt) => attempt.answers, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'attemptId' })
    attempt: QuizAttemptEntity;

    @Column()
    questionId: string;

    @ManyToOne(() => QuestionEntity, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'questionId' })
    question: QuestionEntity;

    @Column({ default: false })
    isCorrect: boolean;

    @Column({ type: 'integer', default: 0 })
    scoreAwarded: number;

    @Column({ type: 'datetime' })
    answeredAt: Date;

    @OneToMany(() => QuizAttemptAnswerOptionEntity, (selectedOption) => selectedOption.attemptAnswer)
    selectedOptions: QuizAttemptAnswerOptionEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
