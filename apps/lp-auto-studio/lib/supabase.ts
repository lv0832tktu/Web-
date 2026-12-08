import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { validateEnvironment } from './environment'

export function supabaseForUser(accessToken: string) {
  const config = validateEnvironment({ SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY })
  if (!config) return null
  return createClient(config.url, config.key, {
    accessToken: async () => accessToken,
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
