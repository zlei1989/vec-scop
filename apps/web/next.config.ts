import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@vec-scope/api', '@vec-scope/base', '@vec-scope/contracts', '@vec-scope/core', '@vec-scope/ui'],
};

export default nextConfig;
