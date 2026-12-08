const bcrypt = require('bcryptjs');
const { createClient } = require('../src/lib/db/createClient.cjs');
const prisma = createClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !name || !password || password.length < 12 || Buffer.byteLength(password) > 72 || email.endsWith('@washnah.test')) {
    throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and a unique ADMIN_PASSWORD (at least 12 characters, at most 72 bytes).');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({ data: { email, name, passwordHash, role: 'superuser', module: 'admin', department: 'Management' } });
  console.log('Administrator created.');
}
main().catch((error) => {
  console.error(error.code === 'P2002' ? 'That account already exists.' : 'Administrator creation failed. Check the administrator settings and database.');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
