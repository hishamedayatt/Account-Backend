import { NextResponse } from 'next/server';
import { AuthError, authenticateEmployee } from '@/lib/auth/localAuth';
import { homePathForRole } from '@/lib/auth/rbac';
import { SESSION_COOKIE, signSessionToken } from '@/lib/auth/session';
import { loginBody } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const body = loginBody.safeParse(await request.json().catch(() => null));

    if (!body.success) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Username and password are required. · اسم المستخدم وكلمة المرور مطلوبان.',
        },
        { status: 400 },
      );
    }

    const { username, password } = body.data;
    const forwarded = request.headers.get('x-forwarded-for');
    const clientIp = forwarded ? forwarded.split(',')[0].trim() : (request.headers.get('x-real-ip')?.trim() || '');
    const user = await authenticateEmployee(username, password, clientIp);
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
      { ok: false, error: 'Unable to sign in.' },
      { status: 500 },
    );
  }
}
