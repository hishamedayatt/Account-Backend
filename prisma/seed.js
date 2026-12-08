const { createClient } = require('../src/lib/db/createClient.cjs');
const bcrypt = require('bcryptjs');

if (process.env.NODE_ENV !== 'development') {
  throw new Error('Demo seeding requires NODE_ENV=development. Use db:admin for production.');
}
const prisma = createClient();

async function main() {
  const passwordHash = await bcrypt.hash('test1234', 10);

  const users = [
    {
      email: 'admin@washnah.test',
      name: 'Super Admin',
      department: 'Management',
      role: 'superuser',
      module: 'admin',
      active: true,
    },
    {
      email: 'procurement@washnah.test',
      name: 'Procurement Employee',
      department: 'Procurement',
      role: 'procurement',
      module: 'procurement',
      active: true,
    },
    {
      email: 'finance@washnah.test',
      name: 'Finance Employee',
      department: 'Finance',
      role: 'finance',
      module: 'finance',
      active: true,
    },
    {
      email: 'viewer@washnah.test',
      name: 'Other Dept Employee',
      department: 'Operations',
      role: 'viewer',
      module: null,
      active: true,
    },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        department: user.department,
        role: user.role,
        module: user.module,
        active: user.active,
      },
      create: { ...user, passwordHash },
    });
  }

  await prisma.portalSetting.upsert({
    where: { key: 'procurement.rates' },
    update: {},
    create: {
      key: 'procurement.rates',
      value: { SAR: 1, USD: 3.75, EUR: 4.35, AED: 1.0211 },
    },
  });

  console.log('Seeded Washnah Portal RBAC users and settings.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
