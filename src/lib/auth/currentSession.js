import { prisma } from '@/lib/db/prisma';
import { normalizeRole } from './rbac';
import { verifySessionToken } from './session';

export async function currentSession(token, { allowPasswordChange = false } = {}) {
  const session = await verifySessionToken(token);
  if (!session?.uid) return { user: null, status: 401 };
  try {
    const row = await prisma.user.findUnique({
      where: { id: session.uid },
      select: {
        id: true, email: true, name: true, department: true, role: true, module: true,
        procurementProjectIds: true, procurementAccess: true, active: true,
        mustChangePassword: true, passwordVersion: true,
      },
    });
    if (!row?.active || row.passwordVersion !== (session.passwordVersion ?? 0)) {
      return { user: null, status: 401 };
    }
    if (row.mustChangePassword && !allowPasswordChange) return { user: null, status: 403 };
    return {
      user: {
        uid: row.id,
        login: row.email,
        name: row.name,
        department: row.department,
        role: normalizeRole(row.role, row.module),
        mustChangePassword: row.mustChangePassword,
        procurementProjectIds: Array.isArray(row.procurementProjectIds) ? row.procurementProjectIds : [],
        procurementAccess: row.procurementAccess || (row.procurementProjectIds?.length ? 'selected' : 'all'),
      },
      passwordVersion: row.passwordVersion,
      status: 200,
    };
  } catch {
    return { user: null, status: 503 };
  }
}
