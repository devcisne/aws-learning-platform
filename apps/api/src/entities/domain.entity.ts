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
import { ExamEntity } from './exam.entity';
import { TopicEntity } from './topic.entity';

@Entity('domains')
@Index(['examId', 'slug'], { unique: true })
export class DomainEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    examId: string;

    @ManyToOne(() => ExamEntity, (exam) => exam.domains, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'examId' })
    exam: ExamEntity;

    @Column()
    slug: string;

    @Column()
    title: string;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({ type: 'integer', nullable: true })
    weightPercent: number | null;

    @Column({ type: 'integer', default: 0 })
    sortOrder: number;

    @OneToMany(() => TopicEntity, (topic) => topic.domain)
    topics: TopicEntity[];

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
