import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    ManyToOne,
    JoinColumn,
    Index,
} from 'typeorm';
import { TopicEntity } from './topic.entity';

@Entity('lessons')
@Index(['topicId', 'slug'], { unique: true })
export class LessonEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    topicId: string;

    @ManyToOne(() => TopicEntity, (topic) => topic.lessons, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'topicId' })
    topic: TopicEntity;

    @Column()
    slug: string;

    @Column()
    title: string;

    @Column({ type: 'text', nullable: true })
    summary: string | null;

    @Column({ type: 'text' })
    contentMarkdown: string;

    @Column({ type: 'text', nullable: true })
    awsDocsUrl: string | null;

    @Column({ type: 'integer', default: 0 })
    sortOrder: number;

    @Column({ default: true })
    isPublished: boolean;

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
