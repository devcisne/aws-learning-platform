export type AuthUser = {
    id: string;
    email: string;
    name: string;
};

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
