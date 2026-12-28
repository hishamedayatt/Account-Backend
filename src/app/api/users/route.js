import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { createUserBody, validationError } from '@/lib/requestValidation';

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

export async function GET() {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  try {
    const users = await prisma.user.findMany({
      select: userSelect,
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json({ users });
  } catch {
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}

export async function POST(request) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  try {
    const body = createUserBody.safeParse(await request.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: validationError(body) }, { status: 400 });

    const { email, name, password, department, role, active, procurementProjectIds, procurementAccess } = body.data;
    const passwordHash = await bcrypt.hash(password, 10);
    const moduleVal = role === 'procurement' || role === 'finance' ? role : role === 'superuser' ? 'admin' : null;
    const allowedProjects = role === 'superuser' ? [] : [...new Set(procurementProjectIds || [])];
    const projectAccess = role === 'superuser' ? 'all' : procurementAccess || (allowedProjects.length ? 'selected' : 'all');
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        department,
        role,
        module: moduleVal,
        procurementProjectIds: allowedProjects,
        procurementAccess: projectAccess,
        active,
      },
      select: userSelect,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'A user with this email already exists.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
  }
}
