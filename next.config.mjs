import { PHASE_PRODUCTION_SERVER } from 'next/constants.js';
import { sessionSecret } from './src/lib/auth/productionConfig.mjs';

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const config = {
  output: 'standalone',
  agentRules: false,
  turbopack: {
    root: import.meta.dirname,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default function nextConfig(phase) {
  if (phase === PHASE_PRODUCTION_SERVER) {
    sessionSecret();
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  }
  return config;
}
