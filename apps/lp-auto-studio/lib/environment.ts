import { z } from 'zod'

const supabase = z.object({
  url: z.url({ protocol: /^https$/ }),
  key: z.string().min(20).refine(key => !key.startsWith('sb_secret_')),
})

export function validateEnvironment(values: { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string }) {
  const url = values.SUPABASE_URL?.trim()
  const key = values.SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url && !key) return null
  const result = supabase.safeParse({ url, key })
  if (!result.success) throw new Error('Set a valid SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY together.')
  if (key?.includes('.')) {
    let role: unknown
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role
    } catch {
      throw new Error('Invalid Supabase publishable key.')
    }
    if (role !== 'anon') throw new Error('Use a Supabase publishable or anon key.')
  } else if (!key?.startsWith('sb_publishable_')) {
    throw new Error('Use a Supabase publishable or anon key.')
  }
  return result.data
}
