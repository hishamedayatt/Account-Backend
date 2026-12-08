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

export async function authenticateEmployee(login, password) {
  const email = String(login || '').trim().toLowerCase();

  if (!process.env.DATABASE_URL) {
    throw new AuthError('Database authentication unavailable.', 503);
  }

  let dbUser;
  try {
    dbUser = await prisma.user.findUnique({ where: { email } });
  } catch {
    throw new AuthError('Database authentication unavailable.', 503);
  }

  if (!dbUser) {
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
    throw new AuthError(
      'Invalid username or password. · اسم المستخدم أو كلمة المرور غير صحيحة.',
      401,
    );
  }

  return {
    uid: dbUser.id,
    name: dbUser.name,
    login: dbUser.email,
    department: dbUser.department,
    role: normalizeRole(dbUser.role, dbUser.module),
  };
}
