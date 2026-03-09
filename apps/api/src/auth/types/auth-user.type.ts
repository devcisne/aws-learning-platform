import { UserRole } from '../../entities';

export type AuthUser = {
    id: string;
    email: string;
    name: string;
    role: UserRole;
};
