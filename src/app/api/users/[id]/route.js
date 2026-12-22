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
  active: true,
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
    const { password, procurementProjectIds, ...data } = body.data;
    const where = { id: id.data };
    if (data.active !== undefined) {
      const current = await prisma.user.findUnique({
        where,
        select: { role: true, module: true, active: true },
      });
      if (!current) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      const protectedStatus = normalizeRole(current.role, current.module) === ROLES.SUPERUSER
        || data.role === ROLES.SUPERUSER;
      if (protectedStatus && data.active !== current.active) {
        return NextResponse.json({ error: 'Super Admin status cannot be changed.' }, { status: 403 });
      }
      // Only write if the checked role and status still match.
      Object.assign(where, current);
    }
    if (data.role !== undefined) {
      data.module = data.role === 'procurement' || data.role === 'finance' ? data.role : data.role === 'superuser' ? 'admin' : null;
      if (data.role === 'superuser') data.procurementProjectIds = [];
    }
    if (procurementProjectIds !== undefined && data.role !== 'superuser') {
      data.procurementProjectIds = [...new Set(procurementProjectIds)];
    }
    if (password !== undefined) data.passwordHash = await bcrypt.hash(password, 10);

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
    await prisma.user.delete({ where: { id: id.data } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error?.code === 'P2025') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}
