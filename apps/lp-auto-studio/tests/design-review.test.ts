import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '../lib/contracts'
import { evaluateVisuals, type BlockMetric, type ViewportMetrics } from '../lib/design/review-evaluation'
import { evaluateWithVision, visionConfig } from '../lib/design/review-vision'
import type { ReviewResult } from '../lib/design/review-schema'

const heroId = '00000000-0000-4000-8000-000000000001'
const layout = {
  id: heroId, type: 'Hero', variant: 'split', height: 800, padding: 80,
  heading: { width: 300, height: 350, x: 10, y: 590, fontSize: 38, lineHeight: 44, clipped: false, characters: 55,
    color: '#222222', background: '#444444' },
  body: { width: 300, height: 30, x: 10, y: 750, fontSize: 14, lineHeight: 16, clipped: false, characters: 65,
    color: '#eeeeee', background: '#444444' },
  image: { width: 240, height: 250, x: 30, y: 60, naturalWidth: 900, naturalHeight: 300, fit: 'cover' },
  cta: null,
} satisfies BlockMetric
const evidence = {
  viewport: 375, viewportHeight: 812, overflow: false, blocks: [layout],
  screenshot: { viewport: 375, imageWidth: 375, imageHeight: 950, pageHeight: 950, capturedHeight: 950, luminanceRange: 120 },
} satisfies ViewportMetrics
const project = { type: 'sales', sections: { [heroId]: { headlineScale: 110 } } } as unknown as Project
const preview = { id: 'current', desktop: 'data:image/webp;base64,AA', mobile: 'data:image/webp;base64,BB' } as ReviewResult

afterEach(() => vi.unstubAllGlobals())

describe('design checks from browser measurements', () => {
  it('suggests safe editable adjustments and points to observed sections', () => {
    const report = evaluateVisuals(project, [evidence])
    expect(report.findings.map(finding => finding.code)).toEqual(expect.arrayContaining([
      'lead-heading-low', 'missing-cta', 'text-contrast', 'body-small', 'strong-image-crop',
    ]))
    expect(report.findings.find(finding => finding.code === 'body-small')).toMatchObject({ viewport: 375, sectionId: heroId })
    expect(report.suggestions).toEqual([{
      sectionId: heroId, headlineScale: 100, spacing: 'compact', bodySize: 16, customText: '#ffffff', fit: 'contain',
    }])
    expect(report.scores.readability).toBeLessThan(80)
  })

  it('identifies repetitive spacing independently of color and preserves card regions when data are sparse', () => {
    const ids = [heroId, '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000004']
    const rows = ids.map(id => ({ ...layout, id, type: 'Feature' }))
    const report = evaluateVisuals(project, [{ ...evidence, blocks: rows }])
    expect(report.findings.find(finding => finding.code === 'uniform-rhythm')).toMatchObject({ sectionId: ids[1], dimension: 'spacing' })
  })
})

describe('optional local vision', () => {
  it('requires explicit local model configuration and disallows cloud model labels', () => {
    expect(visionConfig({} as NodeJS.ProcessEnv)).toBeNull()
    expect(visionConfig({ STUDIO_DESIGN_VISION_MODEL: 'qwen3-vl:235b-cloud' } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(visionConfig({ STUDIO_DESIGN_VISION_MODEL: 'qwen3-vl:4b', STUDIO_DESIGN_VISION_PORT: '12345' } as unknown as NodeJS.ProcessEnv))
      .toEqual({ model: 'qwen3-vl:4b', url: 'http://127.0.0.1:12345/api/chat' })
  })

  it('checks that the model is local and vision-capable before sending images', async () => {
    const network = vi.fn()
      .mockResolvedValueOnce(Response.json({ capabilities: ['vision'] }))
      .mockResolvedValueOnce(Response.json({ message: { content: '{"summary":"本文の余白を確認","findings":[{"dimension":"spacing","message":"主見出しの下に間隔を設ける"}]}' } }))
    vi.stubGlobal('fetch', network)
    await expect(evaluateWithVision(preview, { model: 'qwen3-vl:4b', url: 'http://127.0.0.1:11434/api/chat' }, new AbortController().signal))
      .resolves.toMatchObject({ id: 'current', summary: '本文の余白を確認' })
    expect(network.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(['/api/show', '/api/chat'])
    expect(JSON.parse(network.mock.calls[1][1].body).messages[1].images).toEqual(['AA', 'BB'])
  })

  it('blocks remote models and remote endpoints before uploading screenshots', async () => {
    const network = vi.fn().mockResolvedValueOnce(Response.json({ capabilities: ['vision'], remote_host: 'https://ollama.com' }))
    vi.stubGlobal('fetch', network)
    const signal = new AbortController().signal
    await expect(evaluateWithVision(preview, { model: 'tagged:alias', url: 'http://127.0.0.1:11434/api/chat' }, signal))
      .rejects.toThrow('local vision')
    await expect(evaluateWithVision(preview, { model: 'test:alias', url: 'https://example.com/api/chat' }, signal))
      .rejects.toThrow('loopback')
    expect(network).toHaveBeenCalledTimes(1)
    expect(JSON.parse(network.mock.calls[0][1].body)).toEqual({ model: 'tagged:alias' })
  })
})
