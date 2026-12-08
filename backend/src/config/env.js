import dotenv from 'dotenv';
import { z } from 'zod';
dotenv.config();
const schema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_BASE_URL: z.string().url().default('http://localhost:5000'),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must contain at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  INVITATION_BASE_URL: z.string().url().default('http://localhost:5173/visitor/apply'),
  INVITATION_TTL_HOURS: z.coerce.number().positive().default(72),
  ACCESS_PASS_TTL_HOURS: z.coerce.number().positive().default(24),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USERNAME: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_ENCRYPTION: z.enum(['tls', 'ssl', 'none']).default('tls'),
  EMAIL_FROM_ADDRESS: z.string().optional().default(''),
  EMAIL_FROM_NAME: z.string().optional().default('VisitorsMS'),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  TELEGRAM_BOT_USERNAME: z.string().optional().default(''),
  PAYSTACK_SECRET_KEY: z.string().optional().default(''),

  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_CONNECTION_LIMIT: z.coerce.number().int().positive().default(10),
});
export const env = schema.parse(process.env);
