import { dashboardReadAccess, dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  const access = await dashboardReadAccess('finance');
  if (!access.allowed) return NextResponse.json({ error: 'Dashboard access unavailable' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const rows = await prisma.accountsDocument.findMany();
    const collections = Object.create(null);
    for (const row of rows) {
      if (!collections[row.collection]) collections[row.collection] = Object.create(null);
      collections[row.collection][row.docId] = row.data;
    }

    return NextResponse.json({
      empty: rows.length === 0,
      collections,
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to load accounts data' },
      { status: 500 },
    );
  }
}

export async function POST(request) {
  const access = await dashboardWriteAccess('finance');
  if (!access.allowed) return NextResponse.json({ error: 'Write access required' }, { status: access.status });
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });

  try {
    const body = await request.json().catch(() => ({}));
    const { collection, docId, data } = body;
    if (!collection || !docId) return NextResponse.json({ error: 'collection and docId are required' }, { status: 400 });
    if (body.action === 'set') {
      await prisma.accountsDocument.upsert({
        where: { collection_docId: { collection, docId } },
        update: { data: data ?? {} }, create: { collection, docId, data: data ?? {} },
      });
    } else if (body.action === 'delete') {
      await prisma.accountsDocument.deleteMany({ where: { collection, docId } });
    } else {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Failed to save accounts data' }, { status: 500 });
  }
}
