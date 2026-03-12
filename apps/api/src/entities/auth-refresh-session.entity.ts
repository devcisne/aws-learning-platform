import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from './user.entity';

@Entity('auth_refresh_sessions')
export class AuthRefreshSessionEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Index('IDX_auth_refresh_sessions_userId')
    @Column()
    userId: string;

    @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'userId' })
    user: UserEntity;

    @Index('IDX_auth_refresh_sessions_tokenHash', { unique: true })
    @Column()
    tokenHash: string;

    @Column({ type: 'datetime' })
    expiresAt: Date;

    @Column({ type: 'datetime', nullable: true })
    revokedAt: Date | null;

    @Column({ type: 'varchar', nullable: true })
    replacedBySessionId: string | null;

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
