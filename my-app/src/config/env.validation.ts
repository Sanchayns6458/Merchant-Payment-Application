import { z } from 'zod';

// Validated at boot by ConfigModule: a missing or malformed variable stops the app
// before it serves a request.
export const envSchema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // PostgreSQL, used through TypeORM
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),

  // Redis, used by BullMQ for background jobs
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),

  // Outgoing mail; Mailpit in local development
  SMTP_URL: z.url({ protocol: /^smtps?$/ }),
  // "required" refuses a server without STARTTLS; Mailpit offers none, so local uses "never"
  SMTP_STARTTLS: z
    .enum(['required', 'opportunistic', 'never'])
    .default('required'),
  MAIL_FROM: z.string().min(1),

  // HS256 needs a key of at least 32 bytes: openssl rand -base64 32
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('1h'),

  // Where people sign in; used in the invite email
  APP_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),

  // Share of fake KYB calls that fail (0 to 1), to see retries locally; 0 in tests
  RISK_PROVIDER_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
});

export type Env = z.infer<typeof envSchema>;
