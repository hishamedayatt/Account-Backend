import { NextResponse } from 'next/server';
import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { prisma } from '@/lib/db/prisma';
import { MAX_PROCUREMENT_IMPORT_BYTES, parseProcurementImport } from '@/features/procurement/procurementImport';
import { procurementSnapshotBody, validationError } from '@/lib/requestValidation';

export async function POST(request) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super Admin access required.' }, { status: access.status });

  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return NextResponse.json({ error: 'Upload a JSON file.' }, { status: 415 });
  }
  const tooLarge = () => NextResponse.json({ error: 'The JSON file exceeds 10 MiB.' }, { status: 413 });
  if (Number(request.headers.get('content-length')) > MAX_PROCUREMENT_IMPORT_BYTES) return tooLarge();

  let parsed;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_PROCUREMENT_IMPORT_BYTES) return tooLarge();
      chunks.push(chunk);
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size));
    parsed = parseProcurementImport(text);
    const rates = procurementSnapshotBody.shape.rates.safeParse(parsed.rates);
    if (!rates.success) throw new Error(validationError(rates));
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Invalid Procurement backup.' }, { status: 400 });
  }

  try {
    const { projects, orders, shipments, rates } = parsed;
    const result = await prisma.$transaction(async (tx) => {
      const revisionKey = 'procurement.revision';
      await tx.portalSetting.createMany({ data: [{ key: revisionKey, value: 0 }], skipDuplicates: true });
      // Lock the same row as PUT before changing any snapshot records.
      const revision = await tx.portalSetting.update({
        where: { key: revisionKey },
        data: { updatedAt: new Date() },
        select: { value: true },
      });
      let addedProjects = 0;
      let addedOrders = 0;
      let addedShipments = 0;

      if (projects.length) {
        const res = await tx.procurementProject.createMany({
          data: projects.map((p) => ({
            id: String(p.id),
            name: String(p.name || ''),
            code: p.code ? String(p.code) : null,
            pmEmail: p.pmEmail ? String(p.pmEmail) : null,
            lastReportSent: p.lastReportSent ? String(p.lastReportSent) : null,
            data: p,
          })),
          skipDuplicates: true,
        });
        addedProjects = res.count;
      }

      for (let i = 0; i < orders.length; i += 500) {
        const res = await tx.purchaseOrder.createMany({
          data: orders.slice(i, i + 500).map((o) => ({
            id: String(o.id),
            projectId: String(o.projectId || ''),
            poNumber: String(o.poNumber || ''),
            supplierName: o.supplierName ? String(o.supplierName) : null,
            manualStatus: o.manualStatus ? String(o.manualStatus) : null,
            data: o,
          })),
          skipDuplicates: true,
        });
        addedOrders += res.count;
      }

      for (let i = 0; i < shipments.length; i += 500) {
        const res = await tx.shipment.createMany({
          data: shipments.slice(i, i + 500).map((s) => ({
            id: String(s.id),
            projectId: String(s.projectId || ''),
            poId: s.poId ? String(s.poId) : null,
            poNumber: s.poNumber ? String(s.poNumber) : null,
            shipmentNo: s.shipmentNo ? String(s.shipmentNo) : null,
            siteStatus: s.siteStatus ? String(s.siteStatus) : null,
            data: s,
          })),
          skipDuplicates: true,
        });
        addedShipments += res.count;
      }

      if (rates) {
        await tx.portalSetting.upsert({
          where: { key: 'procurement.rates' },
          update: { value: rates },
          create: { key: 'procurement.rates', value: rates },
        });
      }

      await tx.portalSetting.update({
        where: { key: revisionKey },
        data: { value: Number.isSafeInteger(revision?.value) ? revision.value + 1 : 1 },
      });

      const added = addedProjects + addedOrders + addedShipments;
      return {
        added,
        skipped: parsed.total - added,
        details: {
          projects: addedProjects,
          purchaseOrders: addedOrders,
          shipments: addedShipments,
        },
      };
    });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: 'Could not confirm the import. You can safely retry the same file.' }, { status: 500 });
  }
}
