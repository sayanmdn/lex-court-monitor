import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: [
    'playwright',
    'playwright-core',
    'tesseract.js',
    'pdf-parse',
    'sharp',
    'pg-boss',
    'pino',
    'pino-pretty',
  ],
  turbopack: {
    resolveAlias: {
      canvas: './empty-module.js',
    },
  },
};

export default nextConfig;
