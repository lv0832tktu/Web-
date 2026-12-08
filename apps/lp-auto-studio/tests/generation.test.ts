import sharp from 'sharp'
import { afterEach, expect, test, vi } from 'vitest'
import { buildPrompt } from '../lib/generation/prompt'
import { editInputs, renderImage, restoreUnmasked } from '../lib/generation/quality'
import { providerConfigs, runProvider } from '../lib/generation/providers'
import { generationPlan, type GenerationPlan } from '../lib/generation/schema'
import { propose } from '../lib/research/creative'
import { emptyResearch } from '../lib/research/schema'

const date = new Date().toISOString()
function plan(overrides: Partial<GenerationPlan> = {}): GenerationPlan {
  return {
    projectId: '854cf838-97a6-49bf-8d87-94ccb7465d86', sectionId: '854cf838-97a6-49bf-8d87-94ccb7465d86',
    provider: 'openai', operation: 'generate', size: '1024x1024', role: 'hero',
    project: '京都の茶', subject: 'ほうじ茶のための静かな背景', revision: '',
    creative: { ...propose({ ...emptyResearch, productName: '京都の茶' }, 'brand'), approvedAt: date },
    package: false, sourceAssetId: null, focal: 'center', scale: 60, ...overrides,
  }
}
const hooks = { submitted: vi.fn(async () => {}), cancelled: vi.fn(async () => false) }
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

test('requires approved direction and keeps text and package out of the background prompt', () => {
  const input = plan({ package: true })
  expect(generationPlan.safeParse(input).success).toBe(true)
  expect(generationPlan.safeParse({ ...input, creative: { ...input.creative, approvedAt: null } }).success).toBe(false)
  expect(buildPrompt(input)).toContain('Do not draw any product')
  expect(buildPrompt(input)).toContain('Do not include writing')
  expect(buildPrompt(input)).toContain(input.creative.palette[0])
})

test('rates contrast and composites original package pixels without regeneration', async () => {
  const base = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#343434' } }).png().toBuffer()
  const productData = Buffer.from([240, 20, 50, 255, 0, 0, 0, 0, 240, 20, 50, 255, 0, 0, 0, 0])
  const product = await sharp(productData, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer()
  const result = await renderImage(base, plan({ package: true }), product)
  expect(result.report.productComposite).toBe(true)
  expect(result.report.warnings.join()).toContain('コントラスト')
  const pixels = await sharp(result.output).removeAlpha().raw().toBuffer()
  expect([...pixels.subarray(((Math.round(1024 * .92) - 2) * 1024 + 511) * 3, ((Math.round(1024 * .92) - 2) * 1024 + 511) * 3 + 3)])
    .toEqual([240, 20, 50])
})

test('partially edits only transparent pixels and rejects an unusable mask', async () => {
  const input = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#00ff00' } }).png().toBuffer()
  const output = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff0000' } }).png().toBuffer()
  const mask = await sharp(Buffer.from([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 255]),
    { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer()
  const restored = await restoreUnmasked(input, mask, output)
  const pixels = await sharp(restored).raw().toBuffer()
  expect([...pixels]).toEqual([0, 255, 0, 255, 0, 0, 0, 255, 0, 0, 255, 0])
  await expect(editInputs(input, input, '1024x1024')).rejects.toThrow('alpha')
})

test('makes only bounded provider calls using configured models and typed outputs', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'fixture')
  vi.stubEnv('STUDIO_OPENAI_IMAGE_MODEL', 'gpt-image-fixture')
  vi.stubEnv('STUDIO_OPENAI_IMAGE_MAX_MICROUSD', '60000')
  vi.stubEnv('REPLICATE_API_TOKEN', 'fixture')
  vi.stubEnv('STUDIO_REPLICATE_FLUX_MODEL', 'example/flux-fixture')
  vi.stubEnv('STUDIO_REPLICATE_IMAGE_MAX_MICROUSD', '50000')
  const [openai, flux] = providerConfigs()
  const transport = vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (String(url).endsWith('/images/generations')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'gpt-image-fixture', quality: 'high', n: 1 })
      return Response.json({ data: [{ b64_json: Buffer.from('image').toString('base64') }] })
    }
    if (String(url).includes('/models/')) return Response.json({ id: 'abcdefghijklmnop' })
    if (String(url).includes('/predictions/')) return Response.json({ status: 'succeeded', output: 'https://replicate.delivery/test.webp' })
    return new Response('image', { headers: { 'Content-Type': 'image/webp' } })
  })
  vi.stubGlobal('fetch', transport)
  const request = plan()
  expect((await runProvider(openai, request, 'brief', {}, hooks)).toString()).toBe('image')
  expect((await runProvider(flux, { ...request, provider: 'replicate' }, 'brief', {}, hooks)).toString()).toBe('image')
  expect(hooks.submitted).toHaveBeenCalledWith('abcdefghijklmnop')
  expect(transport).toHaveBeenCalledTimes(4)
  await expect(runProvider(flux, { ...request, operation: 'edit' }, 'brief', {}, hooks)).rejects.toThrow('unsupported')
  expect(transport).toHaveBeenCalledTimes(4)
})
