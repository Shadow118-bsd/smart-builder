import { Request, Response, NextFunction } from 'express';
import { z, type ZodSchema } from 'zod';
import { ValidationAppError } from '../errors/app-error.js';

export function paramStr(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(new ValidationAppError('VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', issues));
    }
    req.body = parsed.data;
    return next();
  };
}

export function validateQuery<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(new ValidationAppError('VALIDATION_ERROR', 'Tham số truy vấn không hợp lệ', issues));
    }
    (req as Request & { validatedQuery: T }).validatedQuery = parsed.data;
    return next();
  };
}
