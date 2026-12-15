import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@flowpilot/shared'],
  reactStrictMode: true,
};

export default nextConfig;
