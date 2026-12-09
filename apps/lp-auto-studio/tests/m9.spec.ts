import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { applyProposal } from '../lib/design/apply'
import type { ProposalResult } from '../lib/design/planner-schema'
import { composeSample, samples } from './m9/cases'

const mime: Record<string, string> = {
  html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', webp: 'image/webp',
}

async function prepare(request: APIRequestContext, sample: typeof samples[number], index: number) {
  const { project, asset } = composeSample(sample, index)
  const result = await request.post('/api/design-proposals', { data: { project, sector: sample.sector } })
  expect(result.ok(), result.ok() ? undefined : await result.text()).toBe(true)
  const proposalSet: ProposalResult = await result.json()
  const proposal = proposalSet.proposals[0]
  expect(proposalSet.recommendedId).toBe(proposal.id)
  return { project: applyProposal(project, proposal, sample.sector), asset, proposalSet }
}

test('recommends five different hero layouts from distinct briefs', async ({ request }) => {
  const layouts = await Promise.all(samples.map(async (sample, index) =>
    (await prepare(request, sample, index)).project.design!.style.layout))
  expect(new Set(layouts).size, layouts.join(', ')).toBe(samples.length)
})

for (const [index, sample] of samples.entries()) {
  test(`exports and independently serves ${sample.slug}`, async ({ request, page }, info) => {
    test.setTimeout(135_000)
    const { project, asset, proposalSet } = await prepare(request, sample, index)
    const data = new FormData()
    data.set('project', JSON.stringify(project))
    data.set(asset.id, new Blob([Uint8Array.from(await readFile('tests/m9/assets/' + asset.name))],
      { type: asset.mime }), asset.name)
    const response = await request.post('/api/delivery?action=zip', { multipart: data, timeout: 110_000 })
    expect(response.ok(), response.ok() ? undefined : await response.text()).toBe(true)
    const archive = unzipSync(await response.body())
    await info.attach('quality-report', { body: Buffer.from(archive['quality-report.json']), contentType: 'application/json' })
    const report = JSON.parse(strFromU8(archive['quality-report.json']))
    expect(report.measurements.map((row: { viewport: number }) => row.viewport)).toEqual(expect.arrayContaining([375, 768, 1440]))
    const site = Object.fromEntries(Object.entries(archive).filter(([path]) => !path.startsWith('previews/')))
    const networkErrors: string[] = []
    const thirdParty: string[] = []
    const loaded = new Set<string>()
    page.on('pageerror', error => networkErrors.push(error.message))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== 'https://m9-static.example') {
        thirdParty.push(url.origin)
        await route.abort()
        return
      }
      const path = url.pathname.slice(1) || 'index.html'
      const content = site[path]
      if (!content) {
        networkErrors.push(path)
        await route.fulfill({ status: 404 })
        return
      }
      loaded.add(path)
      await route.fulfill({ contentType: mime[path.split('.').at(-1)!] ?? 'application/octet-stream', body: Buffer.from(content) })
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const [width, height] of [[1440, 900], [768, 950], [375, 812]]) {
      await page.setViewportSize({ width, height })
      await page.goto('https://m9-static.example/')
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.locator('.hero img')).toHaveJSProperty('complete', true)
      const geometry = await page.locator('.hero').evaluate(hero => {
        const image = hero.querySelector('img')!
        const heading = hero.querySelector('h1')!
        return {
          documentWidth: document.documentElement.scrollWidth,
          overflow: Array.from(document.querySelectorAll('body *')).filter(element =>
            element.getBoundingClientRect().right > innerWidth + 1).map(element =>
              [element.tagName, element.className, Math.round(element.getBoundingClientRect().right)]),
          imageWidth: image.naturalWidth, headingWidth: heading.getBoundingClientRect().width,
          opacity: getComputedStyle(heading).opacity,
        }
      })
      expect(geometry.documentWidth, JSON.stringify(geometry.overflow)).toBeLessThanOrEqual(width + 1)
      expect(geometry.headingWidth).toBeGreaterThan(0)
      expect(geometry.imageWidth).toBeGreaterThan(0)
      expect(geometry.opacity).toBe('1')
      await page.locator('.hero .cta-link').click()
      const hash = new URL(page.url()).hash
      expect(hash).toMatch(/^#[0-9a-f-]+$/)
      await expect(page.locator(`[id="${hash.slice(1)}"]`)).toBeInViewport()
      const faq = page.locator('details').first()
      if (await faq.count()) {
        await faq.locator('summary').click()
        await expect(faq).toHaveAttribute('open', '')
      }
    }
    expect(loaded.has('scripts/gsap.min.js')).toBe(false)
    for (const path of Object.keys(site).filter(path => path.endsWith('.html'))) {
      const response = await page.goto('https://m9-static.example/' + path)
      expect(response?.ok()).toBe(true)
      await expect(page.locator('h1')).toHaveCount(1)
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('https://m9-static.example/')
    if (site['scripts/gsap.min.js']) {
      await expect.poll(() => loaded.has('scripts/gsap.min.js')).toBe(true)
      await expect(page.locator('.hero .inner')).toHaveCSS('opacity', '1')
      await expect(page.locator('.hero img')).toHaveCSS('transform', 'none')
    }
    expect(networkErrors).toEqual([])
    expect(thirdParty).toEqual([])
    expect(report.findings.filter((finding: { severity: string }) => finding.severity === 'error')).toEqual([])
    const dir = process.env.M9_ARTIFACT_DIR ? join(process.env.M9_ARTIFACT_DIR, sample.slug) : info.outputPath(sample.slug)
    await mkdir(dir, { recursive: true })
    const previews = Object.keys(archive).filter(path => /^previews\/(index|products|story)\/(desktop|mobile)\/full\.webp$/.test(path))
    expect(previews).toHaveLength(sample.type === 'brand' ? 6 : 2)
    await Promise.all([
      ...previews.map(path => {
        const [, screen, viewport] = path.split('/')
        return writeFile(join(dir, screen + '-' + viewport + '.webp'), archive[path])
      }),
      writeFile(join(dir, 'quality-report.json'), archive['quality-report.json']),
      writeFile(join(dir, 'site.zip'), zipSync(site, { level: 5 })),
      writeFile(join(dir, 'design.json'), JSON.stringify(proposalSet, null, 2) + '\n'),
    ])
  })
}
