import { dashboardReadAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const access = await dashboardReadAccess('finance');
  if (!access.allowed) return NextResponse.json({ error: 'Dashboard access unavailable' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const collection = searchParams.get('collection')?.trim() || undefined;
    const docId = searchParams.get('docId')?.trim() || undefined;
    const logs = await prisma.accountsAuditLog.findMany({
      where: {
        ...(collection ? { collection } : {}),
        ...(docId ? { docId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ logs });
  } catch {
    return NextResponse.json({ error: 'Failed to load accounts audit history' }, { status: 500 });
  }
}
