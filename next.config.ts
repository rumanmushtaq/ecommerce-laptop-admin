import type { NextConfig } from 'next'

const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000'
// The storefront serves the catalog's product renders (/renders/*.webp); the admin shows the same images
const storeUrl = (process.env.STORE_URL ?? (process.env.VERCEL ? 'https://ecommerce-laptop-three.vercel.app' : 'http://127.0.0.1:5188')).replace(/\/+$/, '')

/** No framing (clickjacking), no MIME sniffing, no full URLs in Referer, no camera/mic/location. */
const securityHeaders = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // next dev would otherwise write an AGENTS.md into the repo on every start
  agentRules: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async rewrites() {
    return [
      // The API is reached through the admin's own origin, so auth cookies stay first-party (SameSite=Lax)
      { source: '/api/:path*', destination: `${apiUrl}/:path*` },
      // Seeded products store their photos as /renders/<name>.webp, files that live in the storefront's public/
      { source: '/renders/:path*', destination: `${storeUrl}/renders/:path*` },
      // The slider's starter pictures live there too
      { source: '/slides/:path*', destination: `${storeUrl}/slides/:path*` },
    ]
  },
}

export default nextConfig
