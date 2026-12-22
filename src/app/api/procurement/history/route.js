import { dashboardReadAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const access = await dashboardReadAccess('procurement');
  if (!access.allowed) return NextResponse.json({ error: 'Dashboard access unavailable' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entityType')?.trim() || undefined;
    const entityId = searchParams.get('entityId')?.trim() || undefined;
    const projectId = searchParams.get('projectId')?.trim() || undefined;
    const user = access.user;
    const restricted = user && user.role !== 'superuser' && Array.isArray(user.procurementProjectIds) && user.procurementProjectIds.length > 0
      ? user.procurementProjectIds.map(String)
      : null;

    if (restricted && projectId && !restricted.includes(projectId)) {
      return NextResponse.json({ logs: [] });
    }

    const logs = await prisma.procurementAuditLog.findMany({
      where: {
        ...(entityType ? { entityType } : {}),
        ...(entityId ? { entityId } : {}),
        ...(projectId ? { projectId } : restricted ? { projectId: { in: restricted } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ logs });
  } catch {
    return NextResponse.json({ error: 'Failed to load procurement audit history' }, { status: 500 });
  }
}
