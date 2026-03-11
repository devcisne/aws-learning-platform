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
import { DomainEntity } from './domain.entity';
import { LessonEntity } from './lesson.entity';
import { QuestionEntity } from './question.entity';

@Entity('topics')
@Index(['domainId', 'slug'], { unique: true })
export class TopicEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    domainId: string;

    @ManyToOne(() => DomainEntity, (domain) => domain.topics, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'domainId' })
    domain: DomainEntity;

    @Column()
    slug: string;

    @Column()
    title: string;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({ type: 'integer', default: 0 })
    sortOrder: number;

    @OneToMany(() => LessonEntity, (lesson) => lesson.topic)
    lessons: LessonEntity[];

    @OneToMany(() => QuestionEntity, (question) => question.topic)
    questions: QuestionEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
