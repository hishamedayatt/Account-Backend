import { currentSession } from '@/lib/auth/currentSession';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const { user, status } = await currentSession(token, { allowPasswordChange: true });
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status });
  }
  return NextResponse.json({ authenticated: true, user });
}
