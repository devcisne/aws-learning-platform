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

    @OneToMany(() => QuestionOptionEntity, (option) => option.question)
    options: QuestionOptionEntity[];

    @OneToMany(() => QuizAttemptAnswerEntity, (answer) => answer.question)
    attemptAnswers: QuizAttemptAnswerEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
