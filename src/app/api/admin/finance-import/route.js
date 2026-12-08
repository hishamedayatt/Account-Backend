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
    const writes = [];
    for (let index = 0; index < rows.length; index += 500) {
      writes.push(prisma.accountsDocument.createMany({ data: rows.slice(index, index + 500), skipDuplicates: true }));
    }
    const results = await prisma.$transaction(writes);
    const added = results.reduce((total, result) => total + result.count, 0);
    return NextResponse.json({ added, skipped: rows.length - added });
  } catch {
    return NextResponse.json({ error: 'Could not confirm the import. You can safely retry the same file.' }, { status: 500 });
  }
}
