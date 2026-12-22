import { dashboardReadAccess, dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { procurementRevision, procurementSnapshotBody, validationError } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';

const DEFAULT_RATES = { SAR: 1, USD: 3.75, EUR: 4.35, AED: 1.0211 };

function getAllowedProjectSet(user) {
  if (!user || user.role === 'superuser' || !Array.isArray(user.procurementProjectIds) || user.procurementProjectIds.length === 0) {
    return null;
  }
  return new Set(user.procurementProjectIds.map(String));
}

function collectEntityAudits(entityType, prevRows, nextRows, user, getProjectId) {
  const prevMap = new Map(prevRows.map((row) => [String(row.id), row]));
  const nextMap = new Map(nextRows.map((row) => [String(row.id), row]));
  const logs = [];
  for (const [id, next] of nextMap) {
    const prev = prevMap.get(id);
    if (!prev) {
      logs.push({ entityType, entityId: id, projectId: getProjectId(next), action: 'create', userId: user.uid, userEmail: user.login, nextData: next });
    } else if (JSON.stringify(prev.data) !== JSON.stringify(next)) {
      logs.push({ entityType, entityId: id, projectId: getProjectId(next), action: 'update', userId: user.uid, userEmail: user.login, previousData: prev.data, nextData: next });
    }
  }
  for (const [id, prev] of prevMap) {
    if (!nextMap.has(id)) {
      logs.push({ entityType, entityId: id, projectId: getProjectId(prev), action: 'delete', userId: user.uid, userEmail: user.login, previousData: prev.data });
    }
  }
  return logs;
}

async function readSnapshot(tx, allowedProjects = null) {
  const [projectRows, orderRows, shipmentRows, ratesSetting, revision] = await Promise.all([
    tx.procurementProject.findMany({ orderBy: { id: 'asc' } }),
    tx.purchaseOrder.findMany({ orderBy: { poNumber: 'asc' } }),
    tx.shipment.findMany({ orderBy: { id: 'asc' } }),
    tx.portalSetting.findUnique({ where: { key: 'procurement.rates' } }),
    tx.portalSetting.findUnique({ where: { key: 'procurement.revision' } }),
  ]);

  const visibleProjects = allowedProjects ? projectRows.filter((row) => allowedProjects.has(String(row.id))) : projectRows;
  const visibleOrders = allowedProjects ? orderRows.filter((row) => allowedProjects.has(String(row.projectId))) : orderRows;
  const visibleShipments = allowedProjects ? shipmentRows.filter((row) => allowedProjects.has(String(row.projectId))) : shipmentRows;
  const empty = visibleProjects.length === 0 && visibleOrders.length === 0 && visibleShipments.length === 0;

  return {
    empty,
    revision: revision?.value ?? 0,
    projects: visibleProjects.map((row) => ({
      ...(typeof row.data === 'object' && row.data ? row.data : {}),
      id: row.id,
      name: row.name,
      code: row.code || '',
      pmEmail: row.pmEmail || '',
      lastReportSent: row.lastReportSent || '',
    })),
    orders: visibleOrders.map((row) => ({
      ...(typeof row.data === 'object' && row.data ? row.data : {}),
      id: row.id,
      projectId: row.projectId,
      poNumber: row.poNumber,
      supplierName: row.supplierName || '',
      manualStatus: row.manualStatus || '',
    })),
    shipments: visibleShipments.map((row) => ({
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
    const allowedProjects = getAllowedProjectSet(access.user);
    const snapshot = await prisma.$transaction((tx) => readSnapshot(tx, allowedProjects), { isolationLevel: 'RepeatableRead' });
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

  const payload = await request.json().catch(() => null);
  const snapshot = procurementSnapshotBody.safeParse(payload);
  if (!snapshot.success) return NextResponse.json({ error: validationError(snapshot) }, { status: 400 });
  const revision = procurementRevision.safeParse(payload.revision);
  if (!revision.success) {
    return NextResponse.json({ error: 'Reload procurement before saving.' }, { status: 428 });
  }
  const body = snapshot.data;
  const projectIds = new Set(body.projects.map((p) => String(p.id)));
  const orderIds = new Set(body.orders.map((o) => String(o.id)));
  for (const order of body.orders) {
    if (!order.projectId || !projectIds.has(String(order.projectId))) {
      return NextResponse.json({ error: `Order ${order.poNumber || order.id} references an unknown project.` }, { status: 400 });
    }
  }
  for (const shipment of body.shipments) {
    if (!shipment.projectId || !projectIds.has(String(shipment.projectId))) {
      return NextResponse.json({ error: `Shipment ${shipment.shipmentNo || shipment.id} references an unknown project.` }, { status: 400 });
    }
    if (shipment.poId && !orderIds.has(String(shipment.poId))) {
      return NextResponse.json({ error: `Shipment ${shipment.shipmentNo || shipment.id} references an unknown purchase order.` }, { status: 400 });
    }
  }
  const allowedProjects = getAllowedProjectSet(access.user);
  if (allowedProjects) {
    const allAllowed =
      body.projects.every((p) => allowedProjects.has(String(p.id))) &&
      body.orders.every((o) => allowedProjects.has(String(o.projectId))) &&
      body.shipments.every((s) => allowedProjects.has(String(s.projectId)));
    if (!allAllowed) {
      return NextResponse.json({ error: 'You only have access to your assigned procurement projects.' }, { status: 403 });
    }
  }
  try {
    const rates = body.rates || DEFAULT_RATES;
    const saved = await prisma.$transaction(async (tx) => {
      const revisionKey = 'procurement.revision';
      // The unique key also serializes the first write on existing databases.
      await tx.portalSetting.createMany({ data: [{ key: revisionKey, value: 0 }], skipDuplicates: true });
      const result = await tx.portalSetting.updateMany({
        where: { key: revisionKey, value: { equals: revision.data } },
        data: { value: revision.data + 1 },
      });
      if (!result.count) return false;
      const allowedIds = allowedProjects ? [...allowedProjects] : null;
      const [prevProjects, prevOrders, prevShipments] = await Promise.all([
        tx.procurementProject.findMany({ where: allowedIds ? { id: { in: allowedIds } } : undefined, select: { id: true, data: true } }),
        tx.purchaseOrder.findMany({ where: allowedIds ? { projectId: { in: allowedIds } } : undefined, select: { id: true, projectId: true, data: true } }),
        tx.shipment.findMany({ where: allowedIds ? { projectId: { in: allowedIds } } : undefined, select: { id: true, projectId: true, data: true } }),
      ]);
      const auditEntries = [
        ...collectEntityAudits('project', prevProjects, body.projects, access.user, (row) => String(row.id)),
        ...collectEntityAudits('order', prevOrders, body.orders, access.user, (row) => String(row.projectId || '') || null),
        ...collectEntityAudits('shipment', prevShipments, body.shipments, access.user, (row) => String(row.projectId || '') || null),
      ];
      if (allowedIds) {
        await tx.shipment.deleteMany({ where: { projectId: { in: allowedIds } } });
        await tx.purchaseOrder.deleteMany({ where: { projectId: { in: allowedIds } } });
        await tx.procurementProject.deleteMany({ where: { id: { in: allowedIds } } });
      } else {
        await tx.shipment.deleteMany({});
        await tx.purchaseOrder.deleteMany({});
        await tx.procurementProject.deleteMany({});
      }
      if (auditEntries.length) {
        await tx.procurementAuditLog.createMany({ data: auditEntries });
      }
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
      if (!allowedProjects) {
        await tx.portalSetting.upsert({
          where: { key: 'procurement.rates' }, update: { value: rates },
          create: { key: 'procurement.rates', value: rates },
        });
      }
      return readSnapshot(tx, allowedProjects);
    });
    if (!saved) return NextResponse.json({ error: 'Procurement has changed.' }, { status: 409 });
    return NextResponse.json({ ok: true, revision: saved.revision, snapshot: saved });
  } catch {
    return NextResponse.json({ error: 'Failed to save procurement data' }, { status: 500 });
  }
}
