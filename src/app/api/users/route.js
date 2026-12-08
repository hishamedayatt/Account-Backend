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
  } catch (error) {
    return NextResponse.json({ error: error?.message || 'Failed to load users' }, { status: 500 });
  }
}

export async function POST(request) {
  const access = await dashboardWriteAccess('users');
  if (!access.allowed) return NextResponse.json({ error: 'Super User access required' }, { status: access.status });
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL is not configured.' }, { status: 503 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const password = String(body.password || '');
    const department = String(body.department || '').trim();
    const role = VALID_ROLES.has(String(body.role || '').toLowerCase())
      ? normalizeRole(body.role)
      : 'viewer';

    if (!email || !name || !password || !department) {
      return NextResponse.json(
        { error: 'email, name, password, and department are required.' },
        { status: 400 },
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const moduleVal = role === 'procurement' || role === 'finance' ? role : role === 'superuser' ? 'admin' : null;
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        department,
        role,
        module: moduleVal,
        active: body.active !== false,
      },
      select: userSelect,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'A user with this email already exists.' }, { status: 409 });
    }
    return NextResponse.json({ error: error?.message || 'Failed to create user' }, { status: 500 });
  }
}
