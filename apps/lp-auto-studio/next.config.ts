import type { NextConfig } from 'next'
import { validateEnvironment } from "./lib/environment"

validateEnvironment({ SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY })

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  experimental: { cpus: 2 },
}

export default config
