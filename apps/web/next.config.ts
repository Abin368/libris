import type { NextConfig } from 'next';

const gatewayOrigin =
  process.env.NEXT_PUBLIC_GATEWAY_ORIGIN ?? 'http://localhost:3000';

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'books.google.com',
      },
      {
        protocol: 'https',
        hostname: 'books.google.com',
      },
      {
        protocol: 'http',
        hostname: 'books.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'books.googleusercontent.com',
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${gatewayOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
