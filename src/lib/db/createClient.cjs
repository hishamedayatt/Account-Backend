const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  const schema = connectionString ? new URL(connectionString).searchParams.get('schema') : null;
  const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 }, { schema: schema || 'public' });
  return new PrismaClient({ adapter });
}

module.exports = { createClient };
