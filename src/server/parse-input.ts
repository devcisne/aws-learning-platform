import type { z } from 'zod';
import { DomainError } from './errors';

// Where external input enters a domain function. The first problem is reported, in the schema's own words.
export const parseInput = <Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> => {
    const result = schema.safeParse(input);
    if (result.success) return result.data;
    throw new DomainError('invalid', result.error.issues[0]?.message ?? 'The input is not valid.');
};
