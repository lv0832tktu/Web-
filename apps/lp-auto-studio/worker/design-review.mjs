import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const [root] = process.argv.slice(2)
const input = JSON.parse(await readFile(join(root, 'review-input.json'), 'utf8'))
const files = new Set(input.files)
const type = {
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
  '.jpeg': 'image/jpeg', '.avif': 'image/avif',
}
const server = createServer(async (request, response) => {
  const path = request.url?.split('?')[0].slice(1)
  if (!path || !files.has(path)) { response.writeHead(404).end(); return }
  try {
    response.writeHead(200, {
      'Content-Type': type[extname(path)] ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    }).end(await readFile(join(root, path)))
  } catch { response.destroy() }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
const sizes = [
  { key: 'mobile', width: 375, height: 812 },
  { key: 'desktop', width: 1440, height: 900 },
]
const reports = Object.fromEntries(input.ids.map(id => [id, {}]))

function pageMetrics() {
  const geometry = (element) => {
    const { width, height, x, y } = element.getBoundingClientRect()
    return { width, height, x, y: y + scrollY }
  }
  function hex(value) {
    // Only compare opaque computed solid colors. Images, alpha and gradients require review.
    const match = value.match(/^rgb\((\d+), (\d+), (\d+)\)$/)
    return match ? '#' + match.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('') : null
  }
  function background(element) {
    while (element) {
      const style = getComputedStyle(element)
      if (style.backgroundImage !== 'none') return null
      const color = hex(style.backgroundColor)
      if (color) return color
      if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') return null
      element = element.parentElement
    }
    return '#ffffff'
  }
  function text(element, ignoreBackground) {
    if (!element || !element.getClientRects().length) return null
    const style = getComputedStyle(element)
    const lineHeight = Number.parseFloat(style.lineHeight)
    return {
      ...geometry(element),
      fontSize: Number.parseFloat(style.fontSize),
      lineHeight: Number.isFinite(lineHeight) ? lineHeight : null,
      clipped: (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 2) ||
        (['hidden', 'clip'].includes(style.overflowY) && element.scrollHeight > element.clientHeight + 2),
      characters: element.textContent?.trim().length ?? 0,
      color: hex(style.color),
      background: ignoreBackground ? null : background(element),
    }
  }

  const blocks = [...document.querySelectorAll('[data-block]')].filter(element => element.getClientRects().length)
    .map(element => {
      const style = getComputedStyle(element)
      const photo = element.querySelector('.media img')
      const copy = element.querySelector('.copy')
      const cta = element.querySelector('.cta-link')
      const copyRect = copy?.getBoundingClientRect()
      const photoRect = photo?.getBoundingClientRect()
      const overlaps = copyRect && photoRect && Math.min(copyRect.right, photoRect.right) > Math.max(copyRect.left, photoRect.left) &&
        Math.min(copyRect.bottom, photoRect.bottom) > Math.max(copyRect.top, photoRect.top)
      const variant = [...element.classList].find(name => !['block', element.dataset.block.toLowerCase()].includes(name) &&
        !name.startsWith('tone-') && !name.startsWith('space-')) ?? 'default'
      return {
        id: element.id, type: element.dataset.block, variant, height: geometry(element).height,
        padding: Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom),
        heading: text(element.querySelector('h1,h2'), overlaps),
        body: text(element.querySelector('p:not(.eyebrow)'), overlaps),
        image: photo ? { ...geometry(photo), naturalWidth: photo.naturalWidth, naturalHeight: photo.naturalHeight, fit: getComputedStyle(photo).objectFit } : null,
        cta: cta ? geometry(cta) : null,
      }
    })
  return {
    overflow: document.documentElement.scrollWidth > innerWidth + 2,
    pageHeight: Math.max(document.documentElement.scrollHeight, innerHeight),
    blocks,
  }
}

let browser
const stop = async () => {
  try { await browser?.close() } finally { server.close(); process.exit(1) }
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
try {
  browser = await chromium.launch({
    executablePath: process.env.STUDIO_CHROMIUM || undefined,
    headless: true, args: ['--disable-dev-shm-usage', '--disable-background-networking'], timeout: 15_000,
  })
  for (const { key, width, height } of sizes) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 1,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    })
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort('blockedbyclient'))
    try {
      for (const id of input.ids) {
        const page = await context.newPage()
        await page.goto(`${origin}/${id}.html`, { waitUntil: 'load', timeout: 12_000 })
        await page.evaluate(async () => {
          await document.fonts.ready
          const images = [...document.images]
          for (const image of images) image.loading = 'eager'
          await Promise.race([Promise.allSettled(images.map(image => image.decode())), new Promise(resolve => setTimeout(resolve, 2500))])
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        const metrics = await page.evaluate(pageMetrics)
        const capturedHeight = Math.min(metrics.pageHeight, key === 'desktop' ? 3300 : 3800)
        const session = await context.newCDPSession(page)
        const { data } = await session.send('Page.captureScreenshot', {
          format: 'png', fromSurface: true, captureBeyondViewport: true,
          clip: { x: 0, y: 0, width, height: capturedHeight, scale: 1 },
        })
        await session.detach()
        const screenshot = Buffer.from(data, 'base64')
        const converted = await sharp(screenshot).resize({ width: key === 'desktop' ? 960 : width, withoutEnlargement: true })
          .webp({ quality: 79 }).toBuffer({ resolveWithObject: true })
        const greyscale = await sharp(screenshot).resize(72, 72, { fit: 'inside' }).greyscale().raw().toBuffer()
        const light = [...greyscale].sort((a, b) => a - b)
        const range = light[Math.floor(light.length * .95)] - light[Math.floor(light.length * .05)]
        await writeFile(join(root, `${id}-${key}.webp`), converted.data)
        reports[id][key] = {
          viewport: width, viewportHeight: height, overflow: metrics.overflow, blocks: metrics.blocks,
          screenshot: {
            viewport: width, imageWidth: converted.info.width, imageHeight: converted.info.height,
            pageHeight: metrics.pageHeight, capturedHeight, luminanceRange: range,
          },
        }
        await page.close()
      }
    } finally { await context.close() }
  }
  await writeFile(join(root, 'review-report.json'), JSON.stringify(reports))
} finally {
  await browser?.close()
  server.close()
}
