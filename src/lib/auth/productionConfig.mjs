import { createHash } from 'node:crypto';

export function sessionSecret() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV !== 'production') return secret || 'development-only';
  if (!secret || secret.length < 32 || secret === 'washnah-portal-dev-secret-change-in-production' ||
      createHash('sha256').update(secret).digest('hex') === '1b2564d548065a7eb26f07c1ad30e5da38e481b144649ad3de4a6d059fd50ea4') {
    throw new Error('Set a private, randomly generated SESSION_SECRET of at least 32 characters.');
  }
  return secret;
}
