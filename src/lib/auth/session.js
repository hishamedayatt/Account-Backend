import { sessionSecret } from './productionConfig.mjs';
/**
 * Signed HTTP-only session cookie utilities using Web Crypto (works in both Edge Middleware and Node.js).
 */

export const SESSION_COOKIE = 'washnah_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret) {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signSessionToken(payload) {
  const data = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const enc = new TextEncoder();
  const body = toBase64Url(enc.encode(JSON.stringify(data)));
  const key = await importHmacKey(sessionSecret());
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sig = toBase64Url(new Uint8Array(sigBuffer));
  return `${body}.${sig}`;
}

export async function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [body, sig] = parts;
  try {
    const enc = new TextEncoder();
    const key = await importHmacKey(sessionSecret());
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sig),
      enc.encode(body),
    );
    if (!valid) return null;

    const json = new TextDecoder().decode(fromBase64Url(body));
    const payload = JSON.parse(json);
    if (!payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function moduleHomePath(moduleName) {
  if (moduleName === 'procurement') return '/procurement';
  if (moduleName === 'finance') return '/accounts';
  return '/login';
}
