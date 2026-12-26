import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@vecscope/api', '@vecscope/base', '@vecscope/contracts', '@vecscope/core', '@vecscope/ui'],
};

export default nextConfig;
