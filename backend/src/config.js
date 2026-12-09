import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const backendRoot = path.resolve(__dirname, '..');
export const repoRoot = path.resolve(backendRoot, '..');

// Load backend/.env if present (native Node env loader, no dotenv dependency).
try {
  process.loadEnvFile(path.join(backendRoot, '.env'));
} catch {
  // no .env file -> fall back to defaults below
}
try {
  process.loadEnvFile(path.join(repoRoot, '.env'));
} catch {
  // ignore
}

const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';
const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  port: Number(process.env.PORT || 3000),
  apiVersion: 'v1',

  // SQLite database file (":memory:" works too and is used by tests)
  dbPath: process.env.DB_PATH || path.join(backendRoot, 'data', 'roadmap.db'),

  // Secrets. The default is only for local development - production MUST set these.
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m', // access token lifetime
  jwtRefreshTtlSeconds: Number(process.env.JWT_REFRESH_TTL_SECONDS || 7 * 24 * 3600),
  sessionTtlMs: Number(process.env.SESSION_TTL_MS || 7 * 24 * 3600 * 1000),

  // Cookie names
  sessionCookieName: 'sid',
  refreshCookieName: 'rt',

  // Rate limits (kept small so the limits are easy to observe/demo)
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 300),
  loginRateLimitMax: Number(process.env.LOGIN_RATE_LIMIT_MAX || 5),
  loginRateLimitWindowMs: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60_000),
  registerRateLimitMax: Number(process.env.REGISTER_RATE_LIMIT_MAX || 10),
  oauthRateLimitMax: Number(process.env.OAUTH_RATE_LIMIT_MAX || 30),

  // Cache TTLs (seconds)
  cacheListTtl: Number(process.env.CACHE_LIST_TTL || 60),
  cacheDetailTtl: Number(process.env.CACHE_DETAIL_TTL || 300),

  // Voice teacher: how long (seconds) a spoken lesson stays in the in-memory cache
  // (lessons are also saved in the teacher_lessons table).
  teacherRateLimitMax: Number(process.env.TEACHER_RATE_LIMIT_MAX || 60), // per minute per IP
  teacherLessonTtl: Number(process.env.TEACHER_LESSON_TTL || 24 * 3600),

  // Bootstrap admin (created only when the users table is empty)
  adminEmail: process.env.ADMIN_EMAIL || 'admin@roadmap.local',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@12345',

  // Paths
  frontendDir: path.join(repoRoot, 'frontend', 'dist'),
  publicDir: path.join(repoRoot, 'public'),
  roadmapsDataDir: path.join(repoRoot, 'src', 'data', 'roadmaps'),
  questionGroupsDir: path.join(repoRoot, 'src', 'data', 'question-groups'),
};

// Refuse to start in production with the development secrets that are public in this repository.
if (config.nodeEnv === 'production') {
  const problems = [];
  if (config.jwtSecret === 'dev-only-insecure-secret-change-me') problems.push('JWT_SECRET');
  if (config.adminPassword === 'Admin@12345') problems.push('ADMIN_PASSWORD');
  if (problems.length) {
    throw new Error(`Set ${problems.join(' and ')} in the environment before running in production.`);
  }
}

export default config;
