import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const monorepoRoot = resolve(__dirname, '../..');

const config: NextConfig = {
  agentRules: false,
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  async rewrites() {
    const api = new URL(process.env.WEB_API_ORIGIN ?? 'http://127.0.0.1:3001');
    if (!['http:', 'https:'].includes(api.protocol) || api.href !== `${api.origin}/`) {
      throw new Error('WEB_API_ORIGIN must be an HTTP origin');
    }
    return [{ source: '/socket.io', destination: new URL('/socket.io/', api).href }];
  },
  experimental: {
    agentUpgrade: false,
  },
};

export default config;
