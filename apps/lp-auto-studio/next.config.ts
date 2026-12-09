import type { NextConfig } from 'next'
import { validateEnvironment } from "./lib/environment"

validateEnvironment({ SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY })

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  serverExternalPackages: ['playwright', 'playwright-core', 'axe-core', 'sharp'],
  outputFileTracingIncludes: {
    '/api/design-review': ['./worker/design-review.mjs'],
    '/api/delivery': ['./worker/delivery.mjs', './node_modules/gsap/dist/gsap.min.js',
      './node_modules/three/build/three*.js', './node_modules/three/LICENSE', './node_modules/axe-core/axe.min.js'],
  },
  experimental: { cpus: 2 },
}

export default config
