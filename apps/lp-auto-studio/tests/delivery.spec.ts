import { readFile, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import { newProject, newSection, terrace } from '../lib/library'
import { emptyResearch } from '../lib/research/schema'
import { propose } from '../lib/research/creative'
import { buildComposition } from '../lib/composition'

test('audits a real multi-page delivery, streams PNG and WebP, and packages opt-in motion', async ({ request, page }, info) => {
  test.setTimeout(100_000)
  const initial = newProject('海鳴り珈琲', 'brand', true)
  initial.research = {
    ...emptyResearch, productName: '海鳴り珈琲', productUrl: 'https://example.org/product',
    facts: [
      { field: 'ingredients', value: 'コーヒー豆', source: null, status: 'user-provided', retrievedAt: new Date().toISOString(), confidence: 1 },
      { field: 'usage', value: '豆を挽く\n湯を注ぐ', source: null, status: 'user-provided', retrievedAt: new Date().toISOString(), confidence: 1 },
    ],
  }
  const creative = { ...propose(initial.research, initial.type), approvedAt: new Date().toISOString() }
  const project = buildComposition(initial, creative, true)
  const hero = Object.values(project.sections).find(section => section.type === 'Hero')!
  hero.motion = 'type'
  hero.stage = true
  const bad = newSection('CTA', { heading: '試験リンク', cta: '移動', href: '#missing' })
  project.order.splice(project.order.length - 1, 0, bad.id)
  project.sections[bad.id] = bad
  const bytes = await readFile('public/studio/terrace.webp')

  const payload = () => {
    const data = new FormData()
    data.set('project', JSON.stringify(project))
    data.set('canonical', 'https://example.org/cafe/')
    data.set(terrace.id, new Blob([Uint8Array.from(bytes)], { type: 'image/webp' }), 'terrace.webp')
    return data
  }
  const analysis = await request.post('/api/delivery?action=qa', { multipart: payload(), timeout: 75_000 })
  expect(analysis.ok(), await analysis.text()).toBe(true)
  const quality = await analysis.json()
  expect(quality.measurements).toHaveLength(9)
  expect(quality.measurements.map((item: { viewport: number }) => item.viewport)).toEqual(
    expect.arrayContaining([375, 768, 1440]))
  expect(quality.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'broken-link' })]))
  expect(quality.findings.map((item: { code: string }) => item.code)).not.toContain('horizontal-overflow')
  expect(quality.findings.map((item: { code: string }) => item.code)).not.toContain('missing-resource')

  const delivery = await request.post('/api/delivery?action=zip', { multipart: payload(), timeout: 85_000 })
  expect(delivery.ok(), delivery.ok() ? undefined : await delivery.text()).toBe(true)
  const archive = unzipSync(await delivery.body())
  expect(Object.keys(archive)).toEqual(expect.arrayContaining([
    'index.html', 'products.html', 'story.html', 'styles/site.css', 'scripts/site.js',
    'scripts/gsap.min.js', 'scripts/stage.js', 'scripts/three.module.js', 'scripts/three.core.js', 'licenses/three.txt',
    'quality-report.json', 'manifest.json', 'robots.txt', 'sitemap.xml',
    'previews/index/desktop/full.png', 'previews/index/mobile/full.webp',
    `previews/index/desktop/sections/${hero.id}.png`,
  ]))
  expect(strFromU8(archive['products.html'])).toContain('コーヒー豆')
  expect(strFromU8(archive['index.html'])).toContain('https://example.org/cafe/')
  expect(Buffer.from(archive['previews/index/desktop/full.png']).readUInt32BE(16)).toBe(1440)
  expect(Buffer.from(archive['previews/index/mobile/full.webp']).subarray(8, 12).toString()).toBe('WEBP')
  expect(archive[`assets/${terrace.id}-480w.webp`]).toBeDefined()
  await writeFile(info.outputPath('delivery-desktop.png'), archive['previews/index/desktop/full.png'])
  await writeFile(info.outputPath('delivery-mobile.png'), archive['previews/index/mobile/full.png'])
  const assets: string[] = []
  const mime: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', webp: 'image/webp' }
  await page.route('https://delivery.example/**', async route => {
    const path = new URL(route.request().url()).pathname.slice(1) || 'index.html'
    assets.push(path)
    const entry = archive[path]
    if (!entry) { await route.fulfill({ status: 404 }); return }
    await route.fulfill({ contentType: mime[path.split('.').at(-1)!] ?? 'application/octet-stream', body: Buffer.from(entry) })
  })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('https://delivery.example/index.html')
  await expect.poll(() => assets.includes('scripts/gsap.min.js')).toBe(true)
  expect(assets).not.toContain('scripts/three.module.js')
  await page.getByRole('button', { name: '画像を3Dで見る' }).click()
  await expect.poll(() => assets.includes('scripts/three.module.js')).toBe(true)
  await expect(page.getByRole('button', { name: /3D表示を閉じる|3Dを利用できません/ })).toBeVisible()
  await page.getByRole('link', { name: '商品情報', exact: true }).click()
  await expect(page).toHaveURL(/products\.html$/)
  await expect(page.getByText('コーヒー豆', { exact: true })).toBeVisible()
})

test('runs dashboard checks and applies a reversible automatic correction', async ({ page }, info) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await page.getByRole('button', { name: 'スタイル', exact: true }).click()
  await page.getByLabel('セクションの背景色', { exact: true }).fill('#282828')
  await page.getByLabel('セクションの文字色', { exact: true }).fill('#292929')
  await page.getByRole('button', { name: '納品・品質検査' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/セクションの文字コントラストが4.5:1未満/)).toBeVisible()
  await dialog.getByRole('button', { name: '安全に直せる項目を修正' }).click()
  await expect(dialog.getByText(/セクションの文字コントラストを調整/)).toBeVisible()
  await expect(dialog.getByText(/セクションの文字コントラストが4.5:1未満/)).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Playwright で検査' }).click()
  await expect(dialog.getByRole('heading', { name: 'Playwright と商品情報の検査結果' })).toBeVisible({ timeout: 45_000 })
  await expect(dialog.getByRole('cell', { name: '375px' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('delivery-dashboard.png') })
  await dialog.getByRole('button', { name: '閉じる' }).click()
  await page.getByRole('button', { name: '元に戻す' }).click()
  await expect(page.getByLabel('セクションの文字色', { exact: true })).toHaveValue('#292929')
})
