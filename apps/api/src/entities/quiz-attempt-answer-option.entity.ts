import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from 'typeorm';
import { QuestionOptionEntity } from './question-option.entity';
import { QuizAttemptAnswerEntity } from './quiz-attempt-answer.entity';

@Entity('quiz_attempt_answer_options')
@Index(['attemptAnswerId', 'optionId'], { unique: true })
export class QuizAttemptAnswerOptionEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    attemptAnswerId: string;

    @ManyToOne(() => QuizAttemptAnswerEntity, (attemptAnswer) => attemptAnswer.selectedOptions, {
        onDelete: 'CASCADE',
    })
    @JoinColumn({ name: 'attemptAnswerId' })
    attemptAnswer: QuizAttemptAnswerEntity;

    @Column()
    optionId: string;

    @ManyToOne(() => QuestionOptionEntity, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'optionId' })
    option: QuestionOptionEntity;

    @CreateDateColumn()
    createdAt: Date;
}
