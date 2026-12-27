import { prisma } from '@/lib/db/prisma';
import { normalizeRole } from './rbac';
import { verifySessionToken } from './session';

export async function currentSession(token) {
  const session = await verifySessionToken(token);
  if (!session?.uid) return { user: null, status: 401 };
  try {
    const row = await prisma.user.findUnique({
      where: { id: session.uid },
      select: { id: true, email: true, name: true, department: true, role: true, module: true, procurementProjectIds: true, procurementAccess: true, active: true },
    });
    if (!row?.active) return { user: null, status: 401 };
    return {
      user: {
        uid: row.id,
        login: row.email,
        name: row.name,
        department: row.department,
        role: normalizeRole(row.role, row.module),
        procurementProjectIds: Array.isArray(row.procurementProjectIds) ? row.procurementProjectIds : [],
        procurementAccess: row.procurementAccess || (row.procurementProjectIds?.length ? 'selected' : 'all'),
      },
      status: 200,
    };
  } catch {
    return { user: null, status: 503 };
  }
}
