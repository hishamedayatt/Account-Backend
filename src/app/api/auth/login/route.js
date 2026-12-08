import { NextResponse } from 'next/server';
import { AuthError, authenticateEmployee } from '@/lib/auth/localAuth';
import { homePathForRole } from '@/lib/auth/rbac';
import { SESSION_COOKIE, signSessionToken } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const username = String(body.username || '').trim();
    const password = String(body.password || '');

    if (!username || !password) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Username and password are required. · اسم المستخدم وكلمة المرور مطلوبان.',
        },
        { status: 400 },
      );
    }

    const user = await authenticateEmployee(username, password);
    const token = await signSessionToken(user);
    const redirectTo = homePathForRole(user.role);

    const response = NextResponse.json({
      ok: true,
      user,
      redirectTo,
    });

    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { ok: false, error: error?.message || 'Unexpected server error' },
      { status: 500 },
    );
  }
}
