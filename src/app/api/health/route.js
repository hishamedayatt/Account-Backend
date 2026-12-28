import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // Read the required tables, including on a freshly migrated empty database.
    await Promise.all([
      prisma.user.findFirst({ select: { id: true, active: true, role: true, mustChangePassword: true, passwordVersion: true } }),
      prisma.accountsDocument.findFirst({ select: { docId: true, collection: true } }),
      prisma.procurementProject.findFirst({ select: { id: true } }),
      prisma.purchaseOrder.findFirst({ select: { id: true } }),
      prisma.shipment.findFirst({ select: { id: true } }),
      prisma.portalSetting.findFirst({ select: { key: true } }),
    ]);
    return NextResponse.json({ ok: true, database: 'connected', timestamp: new Date().toISOString() });
  } catch {
    return NextResponse.json({ ok: false, database: 'unavailable' }, { status: 503 });
  }
}
