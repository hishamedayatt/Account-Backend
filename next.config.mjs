import { PHASE_PRODUCTION_SERVER } from 'next/constants.js';
import { sessionSecret } from './src/lib/auth/productionConfig.mjs';

/** @type {import('next').NextConfig} */
const config = {
  output: 'standalone',
  agentRules: false,
  turbopack: {
    root: import.meta.dirname,
  },
};

export default function nextConfig(phase) {
  if (phase === PHASE_PRODUCTION_SERVER) {
    sessionSecret();
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  }
  return config;
}
