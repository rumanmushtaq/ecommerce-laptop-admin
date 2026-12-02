import type { NextConfig } from 'next'

const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The API is reached through the admin's own origin, so auth cookies stay first-party (SameSite=Lax)
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }]
  },
}

export default nextConfig
