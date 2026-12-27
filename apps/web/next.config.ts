import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { readWebEnvironment } from './src/lib/env-schema';

const config: NextConfig = {
  poweredByHeader: false,
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
    ]),
};

export default function nextConfig(phase: string): NextConfig {
  // Fail the build, not the first visitor, when configuration is missing. "next typegen" also runs
  // in the build phase, but it only writes types and must work without configuration.
  if (phase === PHASE_PRODUCTION_BUILD && !process.argv.includes('typegen')) {
    readWebEnvironment(process.env);
  }
  return config;
}
