import { dashboardReadAccess, dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

const DEFAULT_RATES = { SAR: 1, USD: 3.75, EUR: 4.35, AED: 1.0211 };

async function readSnapshot(tx) {
  const [projectRows, orderRows, shipmentRows, ratesSetting, revision] = await Promise.all([
    tx.procurementProject.findMany({ orderBy: { id: 'asc' } }),
    tx.purchaseOrder.findMany({ orderBy: { poNumber: 'asc' } }),
    tx.shipment.findMany({ orderBy: { id: 'asc' } }),
    tx.portalSetting.findUnique({ where: { key: 'procurement.rates' } }),
    tx.portalSetting.findUnique({ where: { key: 'procurement.revision' } }),
  ]);

  const empty = projectRows.length === 0 && orderRows.length === 0 && shipmentRows.length === 0;

  return {
    empty,
    revision: revision?.value ?? 0,
    projects: projectRows.map((row) => ({
      ...(typeof row.data === 'object' && row.data ? row.data : {}),
      id: row.id,
      name: row.name,
      code: row.code || '',
      pmEmail: row.pmEmail || '',
      lastReportSent: row.lastReportSent || '',
    })),
    orders: orderRows.map((row) => ({
      ...(typeof row.data === 'object' && row.data ? row.data : {}),
      id: row.id,
      projectId: row.projectId,
      poNumber: row.poNumber,
      supplierName: row.supplierName || '',
      manualStatus: row.manualStatus || '',
    })),
    shipments: shipmentRows.map((row) => ({
      ...(typeof row.data === 'object' && row.data ? row.data : {}),
      id: row.id,
      projectId: row.projectId,
      poId: row.poId || '',
      poNumber: row.poNumber || '',
      shipmentNo: row.shipmentNo || '',
      siteStatus: row.siteStatus || '',
    })),
    rates: ratesSetting?.value || DEFAULT_RATES,
  };
}

export async function GET() {
  const access = await dashboardReadAccess('procurement');
  if (!access.allowed) return NextResponse.json({ error: 'Dashboard access unavailable' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });
  }

  try {
    const snapshot = await prisma.$transaction(readSnapshot, { isolationLevel: 'RepeatableRead' });
    return NextResponse.json(snapshot);
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to load procurement data' },
      { status: 500 },
    );
  }
}

export async function PUT(request) {
  const access = await dashboardWriteAccess('procurement');
  if (!access.allowed) return NextResponse.json({ error: 'Write access required' }, { status: access.status });
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  if (!body || ![body.projects, body.orders, body.shipments].every(Array.isArray)) {
    return NextResponse.json({ error: 'A complete procurement snapshot is required' }, { status: 400 });
  }
  if (!Number.isSafeInteger(body.revision) || body.revision < 0) {
    return NextResponse.json({ error: 'Reload procurement before saving.' }, { status: 428 });
  }
  try {
    const rates = body.rates || DEFAULT_RATES;
    const saved = await prisma.$transaction(async (tx) => {
      const revisionKey = 'procurement.revision';
      // The unique key also serializes the first write on existing databases.
      await tx.portalSetting.createMany({ data: [{ key: revisionKey, value: 0 }], skipDuplicates: true });
      const result = await tx.portalSetting.updateMany({
        where: { key: revisionKey, value: { equals: body.revision } },
        data: { value: body.revision + 1 },
      });
      if (!result.count) return false;
      await tx.shipment.deleteMany({});
      await tx.purchaseOrder.deleteMany({});
      await tx.procurementProject.deleteMany({});
      if (body.projects.length) await tx.procurementProject.createMany({
        data: body.projects.map((p) => ({
          id: String(p.id), name: String(p.name || ''), code: p.code || null,
          pmEmail: p.pmEmail || null, lastReportSent: p.lastReportSent || null, data: p,
        })),
      });
      if (body.orders.length) await tx.purchaseOrder.createMany({
        data: body.orders.map((o) => ({
          id: String(o.id), projectId: String(o.projectId || ''), poNumber: String(o.poNumber || ''),
          supplierName: o.supplierName || null, manualStatus: o.manualStatus || null, data: o,
        })),
      });
      if (body.shipments.length) await tx.shipment.createMany({
        data: body.shipments.map((s) => ({
          id: String(s.id), projectId: String(s.projectId || ''), poId: s.poId || null,
          poNumber: s.poNumber || null, shipmentNo: s.shipmentNo || null, siteStatus: s.siteStatus || null, data: s,
        })),
      });
      await tx.portalSetting.upsert({
        where: { key: 'procurement.rates' }, update: { value: rates },
        create: { key: 'procurement.rates', value: rates },
      });
      return readSnapshot(tx);
    });
    if (!saved) return NextResponse.json({ error: 'Procurement has changed.' }, { status: 409 });
    return NextResponse.json({ ok: true, revision: saved.revision, snapshot: saved });
  } catch {
    return NextResponse.json({ error: 'Failed to save procurement data' }, { status: 500 });
  }
}
