import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:postgres@localhost:5432/smart_pc_builder?schema=public'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET phải có ít nhất 32 ký tự')
    .default('smart-pc-builder-dev-jwt-secret-change-me-32chars'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  SEPAY_API_KEY: z.string().optional().default(''),
  SEPAY_BANK_CODE: z.string().default('MBBank'),
  SEPAY_ACCOUNT_NUMBER: z.string().optional().default(''),
  SEPAY_ACCOUNT_NAME: z.string().optional().default(''),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  return EnvSchema.parse(process.env);
}

export const env = loadEnv();
