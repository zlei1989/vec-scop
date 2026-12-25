import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@workbench/api', '@workbench/base', '@workbench/contracts', '@workbench/core', '@workbench/ui'],
};

export default nextConfig;
