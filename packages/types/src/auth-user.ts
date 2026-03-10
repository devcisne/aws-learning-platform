import { UserRole } from './user-role';

export type AuthUser = {
    id: string;
    email: string;
    name: string;
    role: UserRole;
};
