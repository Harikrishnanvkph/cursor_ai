import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    // Enable optimization and cache for remote avatars
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'thumb.wikimedia.org',
        pathname: '/**',
      },
    ],
    minimumCacheTTL: 60 * 60 * 24, // 24h cache
  },
  // Experimental features for better chunk handling
  experimental: {
    proxyTimeout: 180_000,
    optimizePackageImports: ['lucide-react', '@radix-ui/react-icons', 'date-fns'],
    // Improve client-side navigation reliability
    optimisticClientCache: false,
    cpus: 1,
    workerThreads: false,
  },
  // Generate source maps in development for better debugging
  productionBrowserSourceMaps: false,
  // Disable powered by header
  poweredByHeader: false,
  // Strict mode disabled: React Strict Mode causes Chart.js canvases to visibly
  // render twice on every page load (mount → unmount → remount). This is dev-only
  // behavior but produces noticeable chart flickering.
  reactStrictMode: false,
  // Handle trailing slashes consistently
  trailingSlash: false,
  // Improve build output
  // output: 'standalone',
  outputFileTracingRoot: __dirname,
  async rewrites() {
    // Only proxy /api, /auth, /payments to localhost:5000 during local development.
    // In production, clients talk directly to NEXT_PUBLIC_SERVER_URL.
    if (process.env.NODE_ENV === 'production') {
      return [];
    }
    return [
      {
        source: '/api/:path*',
        destination: 'http://localhost:5000/api/:path*',
      },
      {
        source: '/auth/:path*',
        destination: 'http://localhost:5000/auth/:path*',
      },
      {
        source: '/payments/:path*',
        destination: 'http://localhost:5000/payments/:path*',
      },
    ];
  },
}

export default nextConfig
