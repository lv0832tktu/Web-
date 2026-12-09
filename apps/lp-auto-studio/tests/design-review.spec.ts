import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { projectSchema } from '../lib/contracts'
import { reviewResponseSchema } from '../lib/design/review-schema'

const heroId = '00000000-0000-4000-8000-000000000001'
const pictureId = '00000000-0000-4000-8000-000000000002'

function draft(fit: 'cover' | 'contain') {
  return projectSchema.parse({
    schemaVersion: 1, id: '00000000-0000-4000-8000-000000000003', name: '茶のしるし', type: 'sales',
    updatedAt: '2026-12-01T12:00:00.000Z', description: '玄米茶の紹介。',
    theme: { background: '#fffdf5', surface: '#ece7da', text: '#21190e', primary: '#402b25', accent: '#8e201a',
      onPrimary: '#ffffff', typography: 'serif' },
    order: [heroId],
    sections: {
      [heroId]: { id: heroId, type: 'Hero', heading: '茶のしるし', eyebrow: '季節の玄米茶',
        body: '玄米を独自に焼き上げ、深い香りを引き出しました。朝の支度や食後のひとときにお楽しみください。',
        cta: '内容を見る', href: '#main-content', items: [], tone: 'surface', fit,
        focalX: 50, focalY: 50, spacing: 'normal', variant: 'split',
        assetId: pictureId, alt: '朱色の長方形の試験素材', sources: [], video: '', hidden: false, verified: true,
        bodySize: fit === 'cover' ? 14 : 16 },
    },
    assets: { [pictureId]: { id: pictureId, mime: 'image/png', name: 'wide.png', width: 1200, height: 240,
      purpose: 'product', source: 'テスト作成', license: 'テスト作成', createdAt: '2026-12-01T12:00:00.000Z' } },
  })
}

test('review uses a local Chromium to compare screenshots and measured revisions in both widths', async ({ request }, testInfo) => {
  test.setTimeout(65_000)
  const pixels = await sharp({ create: { width: 1200, height: 240, channels: 3, background: '#8e201a' } }).png().toBuffer()
  const form = new FormData()
  form.set('projects', JSON.stringify([{ id: 'current', project: draft('cover') }, { id: 'refined', project: draft('contain') }]))
  form.set(pictureId, new Blob([Uint8Array.from(pixels)], { type: 'image/png' }), 'wide.png')
  const response = await request.post('/api/design-review', { multipart: form })
  const payload: unknown = await response.json()
  expect(response.ok(), JSON.stringify(payload).slice(0, 500)).toBe(true)
  expect(response.headers()['cache-control']).toBe('no-store')
  const { reviews, vision } = reviewResponseSchema.parse(payload)
  expect(vision).toBeUndefined()
  expect(reviews).toHaveLength(2)
  const [current, refined] = reviews
  expect(current.coverage.mobile.viewport).toBe(375)
  expect(current.coverage.desktop.viewport).toBe(1440)
  expect(current.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'body-small', sectionId: heroId })]))
  expect(current.suggestions).toEqual(expect.arrayContaining([expect.objectContaining({ sectionId: heroId, bodySize: 16 })]))
  expect(refined.scores.readability).toBeGreaterThan(current.scores.readability)
  expect(current.desktop).not.toBe(refined.desktop)
  expect(current.mobile).not.toBe(refined.mobile)
  for (const review of reviews) {
    for (const device of ['desktop', 'mobile'] as const) {
      const image = Buffer.from(review[device].split(',')[1], 'base64')
      const meta = await sharp(image).metadata()
      expect(meta.format).toBe('webp')
      expect(meta.width).toBe(review.coverage[device].imageWidth)
      await testInfo.attach(`${review.id}-${device}`, { body: image, contentType: 'image/webp' })
    }
  }
})

test('review rejects cross-site and vision requests without explicit acceptance', async ({ request }) => {
  const form = new FormData()
  form.set('projects', JSON.stringify([{ id: 'current', project: draft('cover') }]))
  form.set('visionId', 'current')
  const crossSite = await request.post('/api/design-review', { multipart: form, headers: { 'Sec-Fetch-Site': 'cross-site' } })
  expect(crossSite.status()).toBe(403)
  const response = await request.post('/api/design-review', { multipart: form })
  expect(response.status()).toBe(403)
  expect(await response.json()).toMatchObject({ error: expect.stringContaining('承認') })

  form.delete('visionId')
  form.set('page', 'story')
  const unpublished = await request.post('/api/design-review', { multipart: form })
  expect(unpublished.status()).toBe(400)
  expect(await unpublished.json()).toMatchObject({ error: expect.stringContaining('掲載') })
})
