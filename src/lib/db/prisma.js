import db from './createClient.cjs';

export const prisma = globalThis.__washnahPrisma ??= db.createClient();
