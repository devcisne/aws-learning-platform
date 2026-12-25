import { compare, hash } from 'bcryptjs';

// Production cost, about 0.2 s per hash on the development machine. Tests inject a lower one.
export const BCRYPT_COST = 12;

export const hashPassword = (password: string, cost: number): Promise<string> => hash(password, cost);

export const verifyPassword = (password: string, passwordHash: string): Promise<boolean> =>
    compare(password, passwordHash);

// Login for an email without an account still compares the password against this hash, so it takes as long as a
// wrong password and the response time does not reveal which emails have accounts. It is the hash of a random
// value that was thrown away, so nothing matches it, and its cost is BCRYPT_COST (a test checks both).
export const DUMMY_PASSWORD_HASH = '$2b$12$bm4vib/qf0FItG7br6Q7BeiZhA9llkb7fsUl/LdQP2.GeGBdzqg6q';
