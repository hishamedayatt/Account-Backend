import { NextResponse } from 'next/server';
import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { prisma } from '@/lib/db/prisma';
import { MAX_FINANCE_IMPORT_BYTES, parseFinanceImport } from '@/features/accounts/data/financeImport';

export async function POST(request) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super Admin access required.' }, { status: access.status });

  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return NextResponse.json({ error: 'Upload a JSON file.' }, { status: 415 });
  }
  const tooLarge = () => NextResponse.json({ error: 'The JSON file exceeds 10 MiB.' }, { status: 413 });
  if (Number(request.headers.get('content-length')) > MAX_FINANCE_IMPORT_BYTES) return tooLarge();

  let rows;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_FINANCE_IMPORT_BYTES) return tooLarge();
      chunks.push(chunk);
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size));
    ({ rows } = parseFinanceImport(text));
  } catch (error) {
    return NextResponse.json({ error: error.message || 'Invalid Finance backup.' }, { status: 400 });
  }

  try {
    const added = await prisma.$transaction(async (tx) => {
      const existing = rows.length
        ? await tx.accountsDocument.findMany({
            where: { docId: { in: [...new Set(rows.map((r) => r.docId))] } },
            select: { collection: true, docId: true },
          })
        : [];
      const existingSet = new Set(existing.map((r) => `${r.collection}\0${r.docId}`));
      const newRows = rows.filter((r) => !existingSet.has(`${r.collection}\0${r.docId}`));

      let count = 0;
      for (let index = 0; index < rows.length; index += 500) {
        const res = await tx.accountsDocument.createMany({ data: rows.slice(index, index + 500), skipDuplicates: true });
        count += res.count;
      }
      for (let index = 0; index < newRows.length; index += 500) {
        await tx.accountsAuditLog.createMany({
          data: newRows.slice(index, index + 500).map((r) => ({
            collection: r.collection,
            docId: r.docId,
            action: 'import',
            userId: access.user.uid,
            userEmail: access.user.login,
            nextData: r.data,
          })),
        });
      }
      return count;
    });
    return NextResponse.json({ added, skipped: rows.length - added });
  } catch {
    return NextResponse.json({ error: 'Could not confirm the import. You can safely retry the same file.' }, { status: 500 });
  }
}
