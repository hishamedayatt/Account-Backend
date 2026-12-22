import { createHash } from 'node:crypto';
import { dashboardReadAccess, dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { financeChangeBody, validationError } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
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

    const body = JSON.stringify({
      empty: rows.length === 0,
      collections,
    });
    const etag = '"' + createHash('sha256').update(body).digest('base64url') + '"';
    const headers = { etag, 'cache-control': 'private, no-store' };
    const previous = request.headers.get('if-none-match');
    if (previous?.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, {
      headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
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
    const body = financeChangeBody.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: validationError(body) }, { status: 400 });
    const { action, collection, docId, data } = body.data;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.accountsDocument.findUnique({
        where: { collection_docId: { collection, docId } },
        select: { data: true },
      });
      if (action === 'set') {
        await tx.accountsDocument.upsert({
          where: { collection_docId: { collection, docId } },
          update: { data }, create: { collection, docId, data },
        });
      } else {
        await tx.accountsDocument.deleteMany({ where: { collection, docId } });
      }
      await tx.accountsAuditLog.create({
        data: {
          collection,
          docId,
          action,
          userId: access.user.uid,
          userEmail: access.user.login,
          ...(existing ? { previousData: existing.data } : {}),
          ...(action === 'set' ? { nextData: data } : {}),
        },
      });
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Failed to save accounts data' }, { status: 500 });
  }
}
