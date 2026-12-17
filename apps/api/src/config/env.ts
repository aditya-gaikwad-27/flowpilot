import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load workspace root .env first, then local apps/api/.env if present (skip in test mode for determinism)
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGIN: z.string().optional().default(''),
  API_BASE_URL: z.string().url().default('http://localhost:4000'),
  MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017/flowpilot'),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-access-secret-change-me-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-refresh-secret-change-me-in-production-32chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  PASSWORD_RESET_EXPIRES_MINUTES: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),

  ENABLE_WORKER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  JOB_LOCK_TTL_MS: z.coerce.number().int().positive().default(180000),
  JOB_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  AI_PROVIDER: z
    .enum(['auto', 'groq', 'gemini', 'openrouter', 'fallback'])
    .default('auto'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.1-8b-instant'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.1-flash-lite'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().default('meta-llama/llama-3.1-8b-instruct:free'),

  PAGESPEED_API_KEY: z.string().optional().default(''),
  AUDIT_USER_AGENT: z.string().default('FlowPilotAudit/1.0'),
  AUDIT_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

  EMAIL_PROVIDER: z.enum(['mock', 'smtp']).default('mock'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('no-reply@flowpilot.local'),

  SEED_ADMIN_EMAIL: z.string().optional().default(''),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function loadEnv(overrides: Record<string, string | undefined> = {}): EnvConfig {
  const merged = { ...process.env, ...overrides };
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    throw new Error('Invalid environment configuration');
  }
  return parsed.data;
}

export const env: EnvConfig = loadEnv();

export function getAllowedOrigins(config: EnvConfig = env): string[] {
  const rawEntries = [
    config.FRONTEND_URL,
    ...config.CORS_ORIGIN.split(',').map((item) => item.trim()),
  ].filter(Boolean);

  const origins = new Set<string>();
  for (const entry of rawEntries) {
    try {
      origins.add(new URL(entry).origin);
    } catch {
      // Ignore malformed optional CORS entries
    }
  }
  return Array.from(origins);
}
