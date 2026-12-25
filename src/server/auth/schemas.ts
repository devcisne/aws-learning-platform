import { z } from 'zod';

// This module has no server-only code on purpose: the login and registration forms validate with the very
// schemas the server applies again.

// bcrypt only reads the first 72 bytes of a password. Longer ones are refused, because accepting them would
// silently ignore the rest.
export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_LENGTH = 8;
export const MIN_NAME_LENGTH = 2;

const text = (field: string): z.ZodString => z.string({ error: `${field} is required.` });

// Compared case-insensitively, so it is stored lowercase.
export const emailSchema = text('Email').trim().toLowerCase().pipe(z.email('Enter a valid email address.'));

export const nameSchema = text('Name')
    .trim()
    .min(MIN_NAME_LENGTH, `Name must be at least ${MIN_NAME_LENGTH} characters.`);

// Passwords are not trimmed: spaces are part of them.
const withinBcryptLimit = (password: string): boolean =>
    new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES;
const TOO_LONG = `Password must be at most ${MAX_PASSWORD_BYTES} bytes.`;

export const newPasswordSchema = text('Password')
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
    .refine(withinBcryptLimit, TOO_LONG);

export const registrationSchema = z.object({ email: emailSchema, name: nameSchema, password: newPasswordSchema });
export type RegistrationInput = z.input<typeof registrationSchema>;

// Login does not enforce the minimum length, which only applies when a password is chosen.
export const loginSchema = z.object({
    email: emailSchema,
    password: text('Password').min(1, 'Enter your password.').refine(withinBcryptLimit, TOO_LONG),
});
export type LoginInput = z.input<typeof loginSchema>;
