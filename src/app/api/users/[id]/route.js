import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { normalizeRole, ROLES } from '@/lib/auth/rbac';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { updateUserBody, userRouteId, validationError } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';

const userSelect = {
  id: true,
  email: true,
  name: true,
  department: true,
  role: true,
  module: true,
  procurementProjectIds: true,
  procurementAccess: true,
  active: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
};

export async function PATCH(request, { params }) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  const id = userRouteId.safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  try {
    const body = updateUserBody.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: validationError(body) }, { status: 400 });
    const { password, procurementProjectIds, procurementAccess, ...data } = body.data;
    const where = { id: id.data };
    if (data.active !== undefined || data.role !== undefined) {
      const current = await prisma.user.findUnique({
        where,
        select: { role: true, module: true, active: true },
      });
      if (!current) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      const currentRole = normalizeRole(current.role, current.module);
      const isSuperuser = currentRole === ROLES.SUPERUSER;
      if ((isSuperuser || data.role === ROLES.SUPERUSER) && data.active !== undefined && data.active !== current.active) {
        return NextResponse.json({ error: 'Super Admin status cannot be changed.' }, { status: 403 });
      }
      if (isSuperuser && data.role !== undefined && data.role !== ROLES.SUPERUSER) {
        return NextResponse.json({ error: 'Super Admin role cannot be downgraded.' }, { status: 403 });
      }
      // Only write if the checked role and status still match.
      Object.assign(where, current);
    }
    if (data.role !== undefined) {
      data.module = data.role === 'procurement' || data.role === 'finance' ? data.role : data.role === 'superuser' ? 'admin' : null;
      if (data.role === 'superuser') {
        data.procurementProjectIds = [];
        data.procurementAccess = 'all';
      }
    }
    if (procurementProjectIds !== undefined && data.role !== 'superuser') {
      data.procurementProjectIds = [...new Set(procurementProjectIds)];
    }
    if (procurementAccess !== undefined && data.role !== 'superuser') {
      data.procurementAccess = procurementAccess;
    } else if (procurementProjectIds !== undefined && procurementAccess === undefined && data.role !== 'superuser') {
      data.procurementAccess = data.procurementProjectIds.length ? 'selected' : 'all';
    }
    if (password !== undefined) {
      if (id.data === access.user.uid) {
        return NextResponse.json({ error: 'Use Change Password to update your own password.' }, { status: 403 });
      }
      data.passwordHash = await bcrypt.hash(password, 10);
      data.mustChangePassword = true;
      data.passwordVersion = { increment: 1 };
    }

    const user = await prisma.user.update({
      where,
      data,
      select: userSelect,
    });
    return NextResponse.json({ user });
  } catch (error) {
    if (error?.code === 'P2025') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}

export async function DELETE(_request, { params }) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  const id = userRouteId.safeParse((await params).id);
  if (!id.success) return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  try {
    const target = await prisma.user.findUnique({
      where: { id: id.data },
      select: { role: true, module: true },
    });
    if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    if (normalizeRole(target.role, target.module) === ROLES.SUPERUSER) {
      return NextResponse.json({ error: 'Super Admin accounts cannot be deleted.' }, { status: 403 });
    }
    if (access.user?.uid === id.data) {
      return NextResponse.json({ error: 'You cannot delete your own account.' }, { status: 403 });
    }
    await prisma.user.delete({ where: { id: id.data } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error?.code === 'P2025') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}
