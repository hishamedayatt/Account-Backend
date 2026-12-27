// The standalone server loads its embedded config instead of next.config.mjs.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production'
      && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { sessionSecret } = await import('./lib/auth/productionConfig.mjs');
    sessionSecret();
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  }
}
