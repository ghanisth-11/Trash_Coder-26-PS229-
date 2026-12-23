import 'dotenv/config';
import { z } from 'zod';

const optionalSecret = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(16).optional(),
);
const optional = z.preprocess((value) => (value === '' ? undefined : value), z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  FIREBASE_PROJECT_ID: z.string().min(1),
  FIREBASE_SERVICE_ACCOUNT_JSON: optional,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  CORS_ORIGINS: z.string().default('http://localhost:3001'),
  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,
  CLOUDINARY_UPLOAD_PRESET: optional,
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  OPENWA_API_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  OPENWA_API_KEY: optionalSecret,
  OPENWA_WEBHOOK_SECRET: optionalSecret,
  WORKER_POLL_MS: z.coerce.number().int().min(500).default(2000),
});
export type Config = z.infer<typeof schema> & { corsOrigins: string[] };

const productionRequired = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'GEMINI_API_KEY',
  'OPENWA_API_URL',
  'OPENWA_API_KEY',
  'OPENWA_WEBHOOK_SECRET',
] as const;

/** Reads and checks the environment. Production refuses emulators, `*` CORS and missing providers. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      `Invalid environment: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  const config = parsed.data;
  const corsOrigins = config.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (!corsOrigins.length) throw new Error('CORS_ORIGINS must contain at least one origin');
  if (config.NODE_ENV === 'production') {
    if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST)
      throw new Error('Emulators are forbidden in production');
    if (corsOrigins.includes('*')) throw new Error('CORS_ORIGINS cannot contain * in production');
    const missing = productionRequired.filter((key) => !config[key]);
    if (missing.length) throw new Error(`Missing production environment: ${missing.join(', ')}`);
  }
  return { ...config, corsOrigins };
}
