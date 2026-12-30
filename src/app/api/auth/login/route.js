import { NextResponse } from 'next/server';
import { AuthError, authenticateEmployee } from '@/lib/auth/localAuth';
import { sessionResponse } from '@/lib/auth/sessionResponse';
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
    const expectedProxySecret = process.env.BACKEND_PROXY_SECRET?.trim();
    const proxyTrusted = !expectedProxySecret || request.headers.get('x-washnah-proxy-secret') === expectedProxySecret;
    const forwarded = request.headers.get('x-forwarded-for');
    const clientIp = proxyTrusted
      ? (request.headers.get('x-washnah-client-ip')?.trim() || (forwarded ? forwarded.split(',')[0].trim() : (request.headers.get('x-real-ip')?.trim() || '')))
      : '';
    return await sessionResponse(await authenticateEmployee(username, password, clientIp));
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
