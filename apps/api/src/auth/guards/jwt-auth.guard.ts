import {
    CanActivate,
    ExecutionContext,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../auth.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
    constructor(
        private readonly jwtService: JwtService,
        private readonly authService: AuthService,
    ) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const authHeader = request.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new UnauthorizedException('Missing or invalid authorization header');
        }

        const token = authHeader.slice('Bearer '.length).trim();

        if (!token) {
            throw new UnauthorizedException('Missing token');
        }

        try {
            const payload = await this.jwtService.verifyAsync<{ sub: string }>(token);
            const user = await this.authService.findById(payload.sub);

            if (!user) {
                throw new UnauthorizedException('User no longer exists');
            }

            request.user = user;
            return true;
        } catch {
            throw new UnauthorizedException('Invalid or expired token');
        }
    }
}
