import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
    Index,
    OneToMany,
} from 'typeorm';
import { UserEntity } from './user.entity';
import { TopicEntity } from './topic.entity';
import { QuizAttemptAnswerEntity } from './quiz-attempt-answer.entity';
import { QuizAttemptQuestionEntity } from './quiz-attempt-question.entity';

export type QuizMode = 'topic' | 'mixed' | 'exam';
export type QuizAttemptStatus = 'in_progress' | 'completed';
export type QuizFinishReason = 'manual' | 'expired';

@Entity('quiz_attempts')
@Index(['userId', 'status'])
export class QuizAttemptEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    userId: string;

    @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'userId' })
    user: UserEntity;

    @Column({ type: 'simple-enum', enum: ['topic', 'mixed', 'exam'] })
    mode: QuizMode;

    @Column({ nullable: true })
    topicId: string | null;

    @ManyToOne(() => TopicEntity, { onDelete: 'SET NULL', nullable: true })
    @JoinColumn({ name: 'topicId' })
    topic: TopicEntity | null;

    @Column({ type: 'simple-enum', enum: ['in_progress', 'completed'], default: 'in_progress' })
    status: QuizAttemptStatus;

    @Column({ type: 'integer' })
    totalQuestions: number;

    @Column({ type: 'datetime' })
    startedAt: Date;

    @Column({ type: 'datetime', nullable: true })
    finishedAt: Date | null;

    @Column({ type: 'integer', nullable: true })
    timeLimitSeconds: number | null;

    @Column({ type: 'datetime', nullable: true })
    expiresAt: Date | null;

    @Column({ type: 'simple-enum', enum: ['manual', 'expired'], nullable: true })
    finishReason: QuizFinishReason | null;

    @OneToMany(() => QuizAttemptAnswerEntity, (answer) => answer.attempt)
    answers: QuizAttemptAnswerEntity[];

    @OneToMany(() => QuizAttemptQuestionEntity, (attemptQuestion) => attemptQuestion.attempt)
    attemptQuestions: QuizAttemptQuestionEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
