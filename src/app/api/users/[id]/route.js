import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { VALID_ROLES, normalizeRole } from '@/lib/auth/rbac';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

const userSelect = {
  id: true,
  email: true,
  name: true,
  department: true,
  role: true,
  module: true,
  active: true,
  createdAt: true,
  updatedAt: true,
};

export async function PATCH(request, { params }) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const data = {};

    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.department !== undefined) data.department = String(body.department).trim();
    if (body.role !== undefined && VALID_ROLES.has(String(body.role).toLowerCase())) {
      const r = normalizeRole(body.role);
      data.role = r;
      data.module = r === 'procurement' || r === 'finance' ? r : r === 'superuser' ? 'admin' : null;
    }
    if (body.active !== undefined) data.active = Boolean(body.active);
    if (body.password) {
      data.passwordHash = await bcrypt.hash(String(body.password), 10);
    }

    const user = await prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });
    return NextResponse.json({ user });
  } catch (error) {
    if (error?.code === 'P2025') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: error?.message || 'Failed to update user' }, { status: 500 });
  }
}

export async function DELETE(_request, { params }) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  try {
    const { id } = await params;
    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error?.code === 'P2025') {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: error?.message || 'Failed to delete user' }, { status: 500 });
  }
}
