import { NextResponse } from 'next/server';

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function middleware(request) {
  const expectedSecret = process.env.BACKEND_PROXY_SECRET?.trim();
  if (!expectedSecret) return NextResponse.next();

  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next();
  }

  const provided = request.headers.get('x-washnah-proxy-secret') || '';
  if (!constantTimeEqual(provided, expectedSecret)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
