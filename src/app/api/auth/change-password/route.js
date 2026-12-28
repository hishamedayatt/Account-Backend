import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { currentSession } from '@/lib/auth/currentSession';
import { AuthError, authenticateEmployee } from '@/lib/auth/localAuth';
import { SESSION_COOKIE } from '@/lib/auth/session';
import { sessionResponse } from '@/lib/auth/sessionResponse';
import { prisma } from '@/lib/db/prisma';
import { changePasswordBody, validationError } from '@/lib/requestValidation';

function failure(error, status) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const { user, passwordVersion, status } = await currentSession(token, { allowPasswordChange: true });
  if (!user) return failure('Session unavailable.', status);
  const body = changePasswordBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return failure(validationError(body), 400);

  try {
    const { currentPassword, newPassword } = body.data;
    // Reuse sign-in verification and its account lockout for both password flows.
    const verified = await authenticateEmployee(user.login, currentPassword);
    if (verified.user.uid !== user.uid || verified.passwordVersion !== passwordVersion) {
      return failure('Sign in again.', 401);
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    // Only one concurrent change or reset may replace this version.
    const updated = await prisma.user.updateMany({
      where: { id: user.uid, active: true, passwordVersion },
      data: { passwordHash, mustChangePassword: false, passwordVersion: { increment: 1 } },
    });
    if (!updated.count) return failure('Sign in again.', 401);
    return await sessionResponse({
      user: { ...verified.user, mustChangePassword: false },
      passwordVersion: passwordVersion + 1,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.statusCode === 401) return failure('Current password is incorrect.', 403);
      return failure(error.message, error.statusCode);
    }
    return failure('Unable to change password.', 500);
  }
}
