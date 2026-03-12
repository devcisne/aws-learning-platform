import {
    ConflictException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { AuthUser, UserRole } from '@aws-learning-platform/types';
import { AuthRefreshSessionEntity, UserEntity } from '../entities';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

type AuthTokensResponse = {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
};

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(UserEntity)
        private readonly usersRepository: Repository<UserEntity>,
        @InjectRepository(AuthRefreshSessionEntity)
        private readonly refreshSessionsRepository: Repository<AuthRefreshSessionEntity>,
        private readonly jwtService: JwtService,
        private readonly configService: ConfigService,
    ) { }

    async register(dto: RegisterDto): Promise<AuthTokensResponse> {
        const existingUser = await this.usersRepository.findOne({
            where: { email: dto.email.toLowerCase() },
        });

        if (existingUser) {
            throw new ConflictException('Email is already registered');
        }

        const passwordHash = await bcrypt.hash(dto.password, 10);

        const user = this.usersRepository.create({
            email: dto.email.toLowerCase(),
            name: dto.name,
            passwordHash,
            role: UserRole.STUDENT,
        });

        const saved = await this.usersRepository.save(user);

        return this.buildAuthResponse(saved);
    }

    async login(dto: LoginDto): Promise<AuthTokensResponse> {
        const user = await this.usersRepository.findOne({
            where: { email: dto.email.toLowerCase() },
        });

        if (!user) {
            throw new UnauthorizedException('Invalid email or password');
        }

        const isValidPassword = await bcrypt.compare(dto.password, user.passwordHash);
        if (!isValidPassword) {
            throw new UnauthorizedException('Invalid email or password');
        }

        return this.buildAuthResponse(user);
    }

    async refresh(refreshToken: string): Promise<AuthTokensResponse> {
        const tokenHash = this.hashToken(refreshToken);
        const refreshSession = await this.refreshSessionsRepository.findOne({
            where: { tokenHash },
            relations: { user: true },
        });

        if (!refreshSession) {
            throw new UnauthorizedException('Invalid refresh token');
        }

        if (refreshSession.revokedAt) {
            await this.revokeAllActiveSessions(refreshSession.userId);
            throw new UnauthorizedException('Refresh token reuse detected');
        }

        if (refreshSession.expiresAt.getTime() <= Date.now()) {
            throw new UnauthorizedException('Refresh token expired');
        }

        if (!refreshSession.user) {
            throw new UnauthorizedException('User no longer exists');
        }

        const nextRefreshToken = await this.rotateRefreshSession(refreshSession);
        const accessToken = await this.signAccessToken(refreshSession.user);

        return {
            accessToken,
            refreshToken: nextRefreshToken,
            user: this.toAuthUser(refreshSession.user),
        };
    }

    async logout(refreshToken: string): Promise<void> {
        const tokenHash = this.hashToken(refreshToken);
        const refreshSession = await this.refreshSessionsRepository.findOne({
            where: { tokenHash },
        });

        if (!refreshSession || refreshSession.revokedAt) {
            return;
        }

        refreshSession.revokedAt = new Date();
        await this.refreshSessionsRepository.save(refreshSession);
    }

    async findById(id: string): Promise<AuthUser | null> {
        const user = await this.usersRepository.findOne({ where: { id } });
        if (!user) {
            return null;
        }

        return this.toAuthUser(user);
    }

    private async buildAuthResponse(user: UserEntity): Promise<AuthTokensResponse> {
        const accessToken = await this.signAccessToken(user);
        const refreshToken = await this.createRefreshSession(user.id);

        return {
            accessToken,
            refreshToken,
            user: this.toAuthUser(user),
        };
    }

    private async signAccessToken(user: UserEntity): Promise<string> {
        return this.jwtService.signAsync({
            sub: user.id,
            email: user.email,
            role: user.role,
        });
    }

    private getRefreshTokenTtlInSeconds(): number {
        return Number(this.configService.get<string>('REFRESH_TOKEN_EXPIRES_IN_SECONDS', '2592000'));
    }

    private async createRefreshSession(userId: string): Promise<string> {
        const refreshToken = this.generateRefreshToken();
        const expiresAt = new Date(Date.now() + this.getRefreshTokenTtlInSeconds() * 1000);

        await this.refreshSessionsRepository.save(
            this.refreshSessionsRepository.create({
                userId,
                tokenHash: this.hashToken(refreshToken),
                expiresAt,
                revokedAt: null,
                replacedBySessionId: null,
            }),
        );

        return refreshToken;
    }

    private async rotateRefreshSession(refreshSession: AuthRefreshSessionEntity): Promise<string> {
        const nextRefreshToken = this.generateRefreshToken();
        const expiresAt = new Date(Date.now() + this.getRefreshTokenTtlInSeconds() * 1000);

        const nextSession = await this.refreshSessionsRepository.save(
            this.refreshSessionsRepository.create({
                userId: refreshSession.userId,
                tokenHash: this.hashToken(nextRefreshToken),
                expiresAt,
                revokedAt: null,
                replacedBySessionId: null,
            }),
        );

        refreshSession.revokedAt = new Date();
        refreshSession.replacedBySessionId = nextSession.id;
        await this.refreshSessionsRepository.save(refreshSession);

        return nextRefreshToken;
    }

    private async revokeAllActiveSessions(userId: string): Promise<void> {
        await this.refreshSessionsRepository
            .createQueryBuilder()
            .update(AuthRefreshSessionEntity)
            .set({ revokedAt: () => 'CURRENT_TIMESTAMP' })
            .where('userId = :userId', { userId })
            .andWhere('revokedAt IS NULL')
            .execute();
    }

    private hashToken(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private generateRefreshToken(): string {
        return randomBytes(64).toString('hex');
    }

    private toAuthUser(user: UserEntity): AuthUser {
        return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
        };
    }
}
