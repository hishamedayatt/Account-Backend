import { NextResponse } from 'next/server';
import { homePathForRole } from './rbac';
import { SESSION_COOKIE, signSessionToken } from './session';

export async function sessionResponse({ user, passwordVersion }) {
  const token = await signSessionToken({ uid: user.uid, passwordVersion });
  const response = NextResponse.json({
    ok: true,
    user,
    redirectTo: user.mustChangePassword ? '/change-password' : homePathForRole(user.role),
  });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return response;
}
