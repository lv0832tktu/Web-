import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const [root, action] = process.argv.slice(2)
const configuration = JSON.parse(await readFile(join(root, 'worker-input.json'), 'utf8'))
const files = new Set(configuration.files)
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css'], ['.js', 'text/javascript'],
  ['.png', 'image/png'], ['.webp', 'image/webp'], ['.jpeg', 'image/jpeg'], ['.avif', 'image/avif'],
])
const server = createServer(async (request, response) => {
  const path = request.url?.split('?')[0].slice(1) || 'index.html'
  if (!files.has(path)) { response.writeHead(404).end(); return }
  try {
    const contents = await readFile(join(root, path))
    response.writeHead(200, {
      'Content-Type': contentTypes.get(extname(path)) ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff',
    }).end(contents)
  } catch { response.writeHead(500).end() }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
const playwrightExecutable = process.env.STUDIO_CHROMIUM
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const report = { findings: [], fixes: [], measurements: [], files: [], external: [] }
const linkTargets = new Map()
const inspected = new Map()
const external = new Set()
const viewports = [
  { label: 'desktop', width: 1440, height: 900, deviceScaleFactor: 1 },
  { label: 'tablet', width: 768, height: 1024, deviceScaleFactor: 1 },
  { label: 'mobile', width: 375, height: 812, deviceScaleFactor: 1 },
]

let previewBytes = 0
async function put(relative, bytes) {
  previewBytes += bytes.length
  if (previewBytes > 90_000_000) throw new Error('STUDIO_PREVIEW_BUDGET')

  const path = join(root, relative)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
  report.files.push(relative)
}

async function tile(session, clip) {
  const { data } = await session.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: true, clip: { ...clip, scale: 1 },
  })
  return Buffer.from(data, 'base64')
}

async function capture(browserPage, data, viewport, name) {
  const session = await browserPage.context().newCDPSession(browserPage)
  const prefix = `previews/${name.replace('.html', '')}/${viewport.label}`
  const width = viewport.width
  const height = Math.min(data.height, 65_000)
  const segment = 6_000
  const joinable = height <= 16_000 && width * height <= 24_000_000
  const tiles = []
  try {
    for (let y = 0; y < height; y += segment) {
      const index = String(Math.floor(y / segment) + 1).padStart(2, '0')
      const input = await tile(session, { x: 0, y, width, height: Math.min(segment, height - y) })
      if (joinable) tiles.push({ input, left: 0, top: y })
      else {
        await put(`${prefix}/full.part${index}.png`, input)
        await put(`${prefix}/full.part${index}.webp`, await sharp(input).webp({ quality: 91 }).toBuffer())
      }
    }
    if (joinable && tiles.length) {
      const png = tiles.length === 1 ? tiles[0].input : await sharp({
        create: { width, height, channels: 3, background: '#ffffff' },
      }).composite(tiles).png().toBuffer()
      await put(`${prefix}/full.png`, png)
      await put(`${prefix}/full.webp`, await sharp(png).webp({ quality: 91 }).toBuffer())
    }
    if (!joinable) report.findings.push({
      code: 'segmented-preview', severity: 'warning', page: name, viewport: width,
      message: '長いページの全体画像を連番タイルで書き出しました。',
    })
    if (data.height > height) report.findings.push({
      code: 'preview-height-limit', severity: 'error', page: name, viewport: width,
      message: '撮影上限の65,000 CSS pxを超えました。残りはHTMLで確認してください。',
    })
    if (viewport.label === 'desktop') {
      for (const block of data.blocks.filter(block => block.height > 0 && block.y < height)) {
        const start = Math.max(0, Math.floor(block.y))
        const bottom = Math.min(height, Math.ceil(block.y + block.height))
        for (let y = start; y < bottom; y += segment) {
          const part = bottom - start > segment ? `.part${String(Math.floor((y - start) / segment) + 1).padStart(2, '0')}` : ''
          const png = await tile(session, { x: 0, y, width, height: Math.min(segment, bottom - y) })
          await put(`${prefix}/sections/${block.id}${part}.png`, png)
        }
      }
    }
  } finally { await session.detach() }
}

let browser
try {
  browser = await chromium.launch({
    executablePath: playwrightExecutable || undefined,
    headless: true,
    args: ['--disable-dev-shm-usage', '--disable-background-networking'],
    timeout: 15_000,
  })
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1,
      reducedMotion: 'reduce', serviceWorkers: 'block', bypassCSP: true,
    })
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort('blockedbyclient'))
    try {
      for (const name of configuration.pages) {
        const page = await context.newPage()
        const add = (code, severity, message, sectionId) => {
          report.findings.push({ code, severity, message, page: name, viewport: viewport.width, sectionId })
        }
        page.on('pageerror', () => add('script', 'error', 'ページのJavaScriptで例外が発生しました。'))
        page.on('response', response => {
          if (new URL(response.url()).origin === origin && response.status() >= 400 &&
              !response.url().endsWith('/favicon.ico')) add('missing-resource', 'error', `素材を読み込めません。${new URL(response.url()).pathname}`)
        })
        await page.addInitScript(() => {
          window.studioMetrics = { lcp: null, cls: 0 };
          try {
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) window.studioMetrics.lcp = entry.startTime;
            }).observe({ type: 'largest-contentful-paint', buffered: true });
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) window.studioMetrics.cls += entry.value;
              }
            }).observe({ type: 'layout-shift', buffered: true });
          } catch { /* Unsupported performance entries. */ }
        })
        await page.goto(`${origin}/${name}`, { waitUntil: 'load', timeout: 16_000 })
        await page.evaluate(async () => {
          await document.fonts.ready
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        const timing = await page.evaluate(() => {
          const navigation = performance.getEntriesByType('navigation')[0]
          const resources = performance.getEntriesByType('resource')
          return {
            loadMs: Math.round(navigation.loadEventEnd), lcpMs: window.studioMetrics.lcp === null ? null : Math.round(window.studioMetrics.lcp),
            cls: Number(window.studioMetrics.cls.toFixed(3)), requests: resources.length + 1,
            transferredBytes: navigation.transferSize + resources.reduce((sum, entry) => sum + entry.transferSize, 0),
          }
        })
        // Load off-screen images only after measuring the normal page load.
        await page.evaluate(async () => {
          const images = [...document.images]
          for (const image of images) image.loading = 'eager'
          await Promise.race([Promise.allSettled(images.map(image => image.decode())), new Promise(resolve => setTimeout(resolve, 5000))])
        })
        const data = await page.evaluate(() => {
          const width = document.documentElement.clientWidth
          const blocks = [...document.querySelectorAll('[data-block]')].map(element => {
            const rect = element.getBoundingClientRect()
            return { id: element.id, y: rect.top + scrollY, height: rect.height }
          })
          const links = [...document.querySelectorAll('a[href]')].map(a => ({
            href: a.getAttribute('href'), sectionId: a.closest('[data-block]')?.id,
          }))
          const images = [...document.images].map(image => {
            const rect = image.getBoundingClientRect()
            const style = getComputedStyle(image)
            // With srcset the browser reports density-corrected CSS dimensions.
            const selected = image.currentSrc.match(/\/assets\/[\da-f-]+-(\d+)w\.webp$/i)
            const ratio = image.naturalWidth / image.naturalHeight
            const width = image.naturalWidth && (selected ? Number(selected[1]) : image.naturalWidth)
            return { width, height: width ? width / ratio : 0, box: rect.width, boxHeight: rect.height,
              renderedWidth: style.objectFit === 'contain' && width ? Math.min(rect.width, rect.height * ratio) : rect.width,
              fit: style.objectFit, alt: image.getAttribute('alt'), section: image.closest('[data-block]')?.id }
          })
          const clipped = [...document.querySelectorAll('[data-block] h1,[data-block] h2,[data-block] h3,[data-block] p,[data-block] a')]
            .filter(element => element.clientWidth > 0 && (element.scrollWidth > element.clientWidth + 2 ||
              (element.scrollHeight > element.clientHeight + 2 && getComputedStyle(element).overflowY === 'hidden')))
            .map(element => element.closest('[data-block]')?.id)
          return {
            width, height: document.documentElement.scrollHeight,
            overflow: document.documentElement.scrollWidth > width + 1, title: document.title,
            description: document.querySelector('meta[name=description]')?.content,
            headings: document.querySelectorAll('h1').length, main: document.querySelectorAll('main').length,
            lang: document.documentElement.lang, canonical: document.querySelector('link[rel=canonical]')?.href,
            ids: [...document.querySelectorAll('[id]')].map(element => element.id),
            links, images, clipped, blocks,
          }
        })
        report.measurements.push({ page: name, viewport: viewport.width, height: data.height, ...timing })
        if (data.overflow) add('horizontal-overflow', 'error', '横スクロールが発生しています。')
        for (const section of new Set(data.clipped)) add('clipped-text', 'error', '文字が表示枠からはみ出しています。', section)
        if (!data.title.trim() || !data.lang || data.headings !== 1 || data.main !== 1) {
          add('seo-structure', 'error', 'タイトル、言語、主見出し、ランドマークを確認してください。')
        }
        if (!data.description?.trim()) add('seo-description', 'warning', '検索結果向けの説明文が未入力です。')
        if (!data.canonical) add('canonical', 'warning', '公開先の正規URLを入力すると canonical とサイトマップを出力できます。')
        if (timing.cls > .1 || timing.lcpMs > 2500 || timing.loadMs > 2500 || timing.transferredBytes > 2_000_000) {
          add('performance-budget', 'warning', '初期読み込みの計測値が予算を超えています。画像サイズ・演出を確認してください。')
        }
        for (const image of data.images) {
          if (!image.width || !image.height) add('missing-image', 'error', '画像が表示されていません。', image.section)
          else if (image.renderedWidth > image.width * 1.12) add('image-resolution', 'warning', '画像の実寸が表示幅に対して小さく、拡大表示されています。', image.section)
          if (!image.alt?.trim()) add('image-alt', 'error', '画像の代替テキストがありません。', image.section)
          if (image.fit === 'cover' && image.height && image.boxHeight) {
            const factor = (image.box / image.boxHeight) / (image.width / image.height)
            if (factor < .57 || factor > 1.75) add('image-crop', 'warning', '画像の大きなトリミングがあります。商品やラベルの位置を確認してください。', image.section)
          }
        }
        await page.addScriptTag({ path: axePath })
        const accessibility = await page.evaluate(async () => (await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })).violations.map(issue => ({ id: issue.id, help: issue.help, count: issue.nodes.length })))
        for (const issue of accessibility) add('axe-' + issue.id, 'error', `${issue.help}（${issue.count}件）`)
        if (viewport.label === 'desktop') {
          inspected.set(name, new Set(data.ids))
          linkTargets.set(name, data.links)
        }
        if (action === 'zip' && (viewport.label === 'desktop' || viewport.label === 'mobile')) {
          await capture(page, data, viewport, name)
        }
        await page.close()
      }
    } finally { await context.close() }
  }
  for (const [page, links] of linkTargets) {
    for (const { href, sectionId } of links) {
      const url = new URL(href, `${origin}/${page}`)
      if (url.origin === origin) {
        const target = url.pathname.slice(1) || 'index.html'
        if (!inspected.has(target) || (url.hash && !inspected.get(target).has(decodeURIComponent(url.hash.slice(1))))) {
          report.findings.push({ code: 'broken-link', severity: 'error', page, sectionId, message: `リンク先を確認してください。${href}` })
        }
      } else if (url.protocol === 'https:' || url.protocol === 'http:') external.add(url.href)
    }
  }
  report.external = [...external].slice(0, 100)
  await writeFile(join(root, 'worker-report.json'), JSON.stringify(report))
} finally {
  await browser?.close()
  server.close()
}
