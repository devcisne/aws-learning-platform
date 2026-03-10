import {
    ConflictException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { AuthUser, UserRole } from '@aws-learning-platform/types';
import { UserEntity } from '../entities';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
    constructor(
        @InjectRepository(UserEntity)
        private readonly usersRepository: Repository<UserEntity>,
        private readonly jwtService: JwtService,
    ) { }

    async register(dto: RegisterDto): Promise<{ accessToken: string; user: AuthUser }> {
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

    async login(dto: LoginDto): Promise<{ accessToken: string; user: AuthUser }> {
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

    async findById(id: string): Promise<AuthUser | null> {
        const user = await this.usersRepository.findOne({ where: { id } });
        if (!user) {
            return null;
        }

        return this.toAuthUser(user);
    }

    private async buildAuthResponse(
        user: UserEntity,
    ): Promise<{ accessToken: string; user: AuthUser }> {
        const authUser = this.toAuthUser(user);

        const accessToken = await this.jwtService.signAsync({
            sub: user.id,
            email: user.email,
            role: user.role,
        });

        return { accessToken, user: authUser };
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
