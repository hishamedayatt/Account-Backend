import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db/prisma';
import { normalizeRole } from './rbac';

export class AuthError extends Error {
  constructor(message, statusCode = 401) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const EMAIL_MAX_FAILURES = 5;
const IP_MAX_FAILURES = 20;

function attemptKeys(email, clientIp) {
  const keys = [{ key: `email:${email}`, max: EMAIL_MAX_FAILURES }];
  const ip = String(clientIp || '').trim();
  if (ip) keys.push({ key: `ip:${ip}`, max: IP_MAX_FAILURES });
  return keys;
}

async function checkLockout(keys, now) {
  const rows = await prisma.loginAttempt.findMany({
    where: { key: { in: keys.map((item) => item.key) } },
    select: { lockedUntil: true },
  });
  if (rows.some((row) => row.lockedUntil && row.lockedUntil > now)) {
    throw new AuthError(
      'Too many failed sign-in attempts. Try again in a few minutes. · محاولات تسجيل دخول خاطئة كثيرة. حاول مرة أخرى بعد قليل.',
      429,
    );
  }
}

async function recordFailures(keys, now) {
  for (const { key, max } of keys) {
    const existing = await prisma.loginAttempt.findUnique({ where: { key } });
    const expired = !existing || (now.getTime() - existing.firstFailAt.getTime() > WINDOW_MS);
    const failures = expired ? 1 : existing.failures + 1;
    const firstFailAt = expired ? now : existing.firstFailAt;
    const lockedUntil = failures >= max ? new Date(now.getTime() + LOCKOUT_MS) : null;
    await prisma.loginAttempt.upsert({
      where: { key },
      create: { key, failures, firstFailAt, lockedUntil },
      update: { failures, firstFailAt, lockedUntil },
    });
  }
}

export async function authenticateEmployee(login, password, clientIp = '') {
  const email = String(login || '').trim().toLowerCase();

  if (!process.env.DATABASE_URL) {
    throw new AuthError('Database authentication unavailable.', 503);
  }

  const now = new Date();
  const keys = attemptKeys(email, clientIp);

  let dbUser;
  try {
    await checkLockout(keys, now);
    dbUser = await prisma.user.findUnique({ where: { email } });
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError('Database authentication unavailable.', 503);
  }

  if (!dbUser) {
    await recordFailures(keys, now).catch(() => {});
    throw new AuthError(
      'Invalid username or password. · اسم المستخدم أو كلمة المرور غير صحيحة.',
      401,
    );
  }
  if (!dbUser.active) {
    throw new AuthError('Account is disabled. · الحساب معطّل.', 403);
  }
  const ok = await bcrypt.compare(password, dbUser.passwordHash);
  if (!ok) {
    await recordFailures(keys, now).catch(() => {});
    throw new AuthError(
      'Invalid username or password. · اسم المستخدم أو كلمة المرور غير صحيحة.',
      401,
    );
  }

  await prisma.loginAttempt.deleteMany({ where: { key: { in: keys.map((item) => item.key) } } }).catch(() => {});

  return {
    passwordVersion: dbUser.passwordVersion,
    user: {
      uid: dbUser.id,
      name: dbUser.name,
      login: dbUser.email,
      department: dbUser.department,
      role: normalizeRole(dbUser.role, dbUser.module),
      mustChangePassword: dbUser.mustChangePassword,
    },
  };
}
