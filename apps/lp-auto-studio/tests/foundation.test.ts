import { expect, test } from 'vitest'
import { link, projectSchema, sectionTypes } from '../lib/contracts'
import { validateEnvironment } from '../lib/environment'

test('manual mode requires no credentials and rejects incomplete or privileged configuration', () => {
  expect(validateEnvironment({})).toBeNull()
  expect(() => validateEnvironment({ SUPABASE_URL: 'https://example.com' })).toThrow()
  expect(() => validateEnvironment({
    SUPABASE_URL: 'https://example.com',
    SUPABASE_PUBLISHABLE_KEY: 'sb_secret_example123456',
  })).toThrow()
  expect(validateEnvironment({
    SUPABASE_URL: 'https://example.com',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example123456',
  })?.url).toBe('https://example.com')
})

test('contracts reject script links and unknown schema versions', () => {
  expect(link.safeParse('javascript:alert(1)').success).toBe(false)
  expect(link.safeParse('#contact').success).toBe(true)
  expect(projectSchema.safeParse({ schemaVersion: 2 }).success).toBe(false)
  expect(new Set(sectionTypes).size).toBe(20)
})
