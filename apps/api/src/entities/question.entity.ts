import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    OneToMany,
    JoinColumn,
    Index,
} from 'typeorm';
import { TopicEntity } from './topic.entity';
import { QuestionOptionEntity } from './question-option.entity';
import { QuizAttemptAnswerEntity } from './quiz-attempt-answer.entity';

export type QuestionType = 'single' | 'multi';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

@Entity('questions')
@Index(['topicId', 'isActive'])
export class QuestionEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    topicId: string;

    @ManyToOne(() => TopicEntity, (topic) => topic.questions, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'topicId' })
    topic: TopicEntity;

    @Column({ type: 'simple-enum', enum: ['single', 'multi'] })
    questionType: QuestionType;

    @Column({ type: 'text' })
    prompt: string;

    @Column({ type: 'text' })
    explanation: string;

    @Column({ type: 'simple-enum', enum: ['easy', 'medium', 'hard'] })
    difficulty: QuestionDifficulty;

    @Column({ type: 'simple-json', default: '[]' })
    tags: string[];

    @Column({ default: true })
    isActive: boolean;

    // Stable id from the content bank (apps/api/content); null for questions created before keys existed.
    @Index('IDX_questions_seedKey', { unique: true })
    @Column({ type: 'varchar', nullable: true })
    seedKey: string | null;

    @Column({ type: 'varchar', nullable: true })
    taskStatement: string | null;

    @Column({ type: 'simple-json', default: '[]' })
    sourceRefs: Array<{ sourceId: string; anchor: string; sha256: string }>;

    // Set when a cited documentation section changed after the question was written; it stays active.
    @Column({ default: false })
    needsReview: boolean;

    @Column({ type: 'text', nullable: true })
    reviewReason: string | null;

    @OneToMany(() => QuestionOptionEntity, (option) => option.question)
    options: QuestionOptionEntity[];

    @OneToMany(() => QuizAttemptAnswerEntity, (answer) => answer.question)
    attemptAnswers: QuizAttemptAnswerEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
