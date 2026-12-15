import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@flowpilot/shared'],
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
