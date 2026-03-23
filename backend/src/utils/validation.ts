import { ZodError } from 'zod';

export function formatZodError(error: ZodError) {
  const firstError = error.issues[0];
  return {
    error: 'VALIDATION_ERROR',
    message: firstError.message,
    field: firstError.path.join('.'),
  };
}
