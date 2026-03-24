import { z } from 'zod';

const nodeEnvSchema = z.enum(['development', 'test', 'production']);

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  JWT_SECRET: z.string().min(32).optional(),
  CORS_ORIGIN: z.string().optional(),
  PORT: z.coerce.number().int().positive().optional(),
  HOST: z.string().optional(),
  BACKEND_PUBLIC_URL: z.string().url().optional(),
  FRONTEND_PUBLIC_URL: z.string().url().optional(),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  RATE_LIMIT_TIME_WINDOW_MS: z.coerce.number().int().positive().optional(),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
  LOGIN_RATE_LIMIT_TIME_WINDOW_MS: z.coerce.number().int().positive().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().optional(),
});

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  jwtSecret: string;
  corsOrigins: string[];
  port: number;
  host: string;
  backendPublicUrl: string;
  frontendPublicUrl: string;
  rateLimitMax: number;
  rateLimitTimeWindowMs: number;
  loginRateLimitMax: number;
  loginRateLimitTimeWindowMs: number;
  openAiApiKey: string | null;
  openAiModel: string;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }

  const raw = parsed.data;
  const nodeEnv = raw.NODE_ENV;
  const logLevel = raw.LOG_LEVEL ?? 'info';
  const port = raw.PORT ?? 3333;
  const host = raw.HOST ?? '0.0.0.0';

  if (nodeEnv === 'production' && !raw.JWT_SECRET) {
    throw new Error('Missing JWT_SECRET in production environment');
  }

  const jwtSecret = raw.JWT_SECRET ?? 'dev-only-jwt-secret-change-before-production';

  const corsOrigins = raw.CORS_ORIGIN
    ? raw.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
    : nodeEnv === 'production'
      ? []
      : ['http://localhost:5173'];

  if (nodeEnv === 'production' && corsOrigins.length === 0) {
    throw new Error('Missing CORS_ORIGIN in production environment');
  }

  const backendPublicUrl = raw.BACKEND_PUBLIC_URL ?? `http://localhost:${port}`;
  const frontendPublicUrl = raw.FRONTEND_PUBLIC_URL ?? (nodeEnv === 'production' ? backendPublicUrl : 'http://localhost:5173');
  const rateLimitMax = raw.RATE_LIMIT_MAX ?? 100;
  const rateLimitTimeWindowMs = raw.RATE_LIMIT_TIME_WINDOW_MS ?? 60000;
  const loginRateLimitMax = raw.LOGIN_RATE_LIMIT_MAX ?? 5;
  const loginRateLimitTimeWindowMs = raw.LOGIN_RATE_LIMIT_TIME_WINDOW_MS ?? 60000;
  const openAiApiKey = raw.OPENAI_API_KEY ?? null;
  const openAiModel = raw.OPENAI_MODEL ?? 'gpt-4.1-mini';

  cachedEnv = {
    nodeEnv,
    logLevel,
    jwtSecret,
    corsOrigins,
    port,
    host,
    backendPublicUrl,
    frontendPublicUrl,
    rateLimitMax,
    rateLimitTimeWindowMs,
    loginRateLimitMax,
    loginRateLimitTimeWindowMs,
    openAiApiKey,
    openAiModel,
  };

  return cachedEnv;
}
