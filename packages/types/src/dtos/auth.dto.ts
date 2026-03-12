import { AuthUser } from '../auth-user';

export type AuthTokensResponseDto = {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
};

export type AuthSessionResponseDto = {
    accessToken: string;
    user: AuthUser;
};

export type AuthMeResponseDto = AuthUser;
