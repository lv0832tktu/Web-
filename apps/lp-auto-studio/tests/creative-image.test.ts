import sharp from 'sharp'
import { expect, test, vi } from 'vitest'
import { composeCreative, removeEdgeBackground } from '../lib/creative-image/raster'
import { starterEdit } from '../lib/creative-image/schema'
import { prepareOutpaint, restoreUnmasked } from '../lib/generation/quality'
import { providerConfigs, runProvider } from '../lib/generation/providers'
import { buildPrompt } from '../lib/generation/prompt'
import { propose } from '../lib/research/creative'
import { emptyResearch } from '../lib/research/schema'
import type { GenerationPlan } from '../lib/generation/schema'

const raster = (width: number, height: number, background: string) =>
  sharp({ create: { width, height, channels: 3, background } }).png().toBuffer()

test('edge removal leaves enclosed label pixels unchanged and the product color survives lossless output', async () => {
  const width = 9
  const data = Buffer.alloc(width * width * 4, 255)
  for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) {
    if (x === 4 && y === 4) continue
    const i = (y * width + x) * 4
    data.set([220, 25, 58, 255], i)
  }
  const original = Buffer.from(data)
  expect(removeEdgeBackground(data, { width, height: width }, 25)).toBe(56)
  expect([...data.subarray(160, 164)]).toEqual([255, 255, 255, 255])
  const product = await sharp(original, { raw: { width, height: width, channels: 4 } }).png().toBuffer()
  const result = await composeCreative({ ...starterEdit, cutout: 'edge', resolution: 1024, warmth: .2, shadow: .6 },
    await raster(96, 64, '#728092'), product)
  expect(result.report).toMatchObject({ width: 1024, height: 683, productIntegrity: 100 })
  expect(result.report.warnings.join()).toContain('補間')
  const { data: output } = await sharp(result.image).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const color = ((Math.round(683 * .9) - 9 + 4) * 1024 + Math.round(1024 * .67 - 4.5) + 3) * 3
  expect([...output.subarray(color, color + 3)]).toEqual([220, 25, 58])
})

test('outpaint restores the original center against a replacement model image', async () => {
  const original = await raster(81, 61, '#20476c')
  const { input, mask } = await prepareOutpaint(original, '1024x1024')
  const flat = await raster(1024, 1024, '#e28040')
  const restored = await restoreUnmasked(input, mask, flat)
  const { data } = await sharp(restored).raw().toBuffer({ resolveWithObject: true })
  const center = (512 * 1024 + 512) * 3
  expect([...data.subarray(center, center + 3)]).toEqual([32, 71, 108])
  expect([...data.subarray(0, 3)]).toEqual([226, 128, 64])
})

test('OpenAI sends a rights-cleared guide separately and never sends the protected product', async () => {
  const plan: GenerationPlan = {
    projectId: crypto.randomUUID(), sectionId: crypto.randomUUID(), provider: 'openai', operation: 'generate',
    referenceGuide: true, size: '1024x1024', role: 'scientific', project: 'Fixture', subject: '素材の概念図', revision: '',
    creative: { ...propose(emptyResearch, 'brand'), approvedAt: new Date().toISOString() },
    package: true, sourceAssetId: crypto.randomUUID(), focal: 'center', scale: 60,
  }
  vi.stubEnv('OPENAI_API_KEY', 'fixture')
  vi.stubEnv('STUDIO_OPENAI_IMAGE_MODEL', 'gpt-image-fixture')
  vi.stubEnv('STUDIO_OPENAI_IMAGE_MAX_MICROUSD', '5000')
  const fetchMock = vi.fn(async (url: string, config: RequestInit) => {
    expect(url.endsWith('/images/edits')).toBe(true)
    const form = config.body as FormData
    expect(await (form.get('image') as Blob).text()).toBe('guide fixture')
    expect(form.has('product')).toBe(false)
    expect(form.has('mask')).toBe(false)
    return Response.json({ data: [{ b64_json: Buffer.from('sample').toString('base64') }] })
  })
  vi.stubGlobal('fetch', fetchMock)
  try {
    const prompt = buildPrompt(plan)
    expect(prompt).toContain('Avoid invented mechanisms')
    expect(prompt).toContain('Do not draw any product')
    await expect(runProvider(providerConfigs()[0], plan, prompt, { guide: Buffer.from('guide fixture') }, {
      submitted: async () => {}, cancelled: async () => false,
    })).resolves.toEqual(Buffer.from('sample'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs() }
})
