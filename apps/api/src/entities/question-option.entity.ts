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
import { QuestionEntity } from './question.entity';
import { QuizAttemptAnswerOptionEntity } from './quiz-attempt-answer-option.entity';

@Entity('question_options')
@Index(['questionId', 'sortOrder'], { unique: true })
export class QuestionOptionEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    questionId: string;

    @ManyToOne(() => QuestionEntity, (question) => question.options, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'questionId' })
    question: QuestionEntity;

    @Column({ type: 'text' })
    content: string;

    @Column({ default: false })
    isCorrect: boolean;

    @Column({ type: 'integer', default: 0 })
    sortOrder: number;

    @OneToMany(() => QuizAttemptAnswerOptionEntity, (selectedOption) => selectedOption.option)
    selectedInAnswers: QuizAttemptAnswerOptionEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
