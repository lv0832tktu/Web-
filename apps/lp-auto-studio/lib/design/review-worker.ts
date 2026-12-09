import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import type { Project } from '../contracts'
import { sectionsForPage } from '../composition'
import { assetPath } from '../delivery/site'
import { safeChildEnvironment } from '../delivery/worker'
import { canRender, hasPublishedContent, renderPage } from '../renderer'
import { evaluateVisuals, type ViewportMetrics } from './review-evaluation'
import type { ReviewInput, ReviewPage, ReviewResult } from './review-schema'

const validFormats: Record<Project['assets'][string]['mime'], string> = {
  'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'heif',
}

async function launchReview(root: string, signal: AbortSignal) {
  const jobSignal = AbortSignal.any([signal, AbortSignal.timeout(100_000)])
  await new Promise<void>((resolve, reject) => {
    const cwd = process.cwd()
    const worker = spawn(process.execPath, [join(cwd, 'worker', 'design-review.mjs'), root], {
      cwd, env: safeChildEnvironment(), stdio: ['ignore', 'ignore', 'pipe'],
      signal: jobSignal, windowsHide: true,
    })
    let logs = ''
    worker.stderr.on('data', chunk => { logs = (logs + String(chunk)).slice(-2400) })
    worker.on('error', error => {
      if (error.name !== 'AbortError') reject(new Error('Playwright のレビュー処理を起動できませんでした。'))
    })
    worker.on('close', code => {
      if (code === 0) { resolve(); return }
      if (jobSignal.aborted) { reject(new Error('デザインの撮影を中止しました。')); return }
      const installationMissing = /executable doesn.t exist|failed to launch|error while loading shared libraries|ENOENT/i.test(logs)
      reject(new Error(installationMissing
        ? 'Chromium を起動できません。Playwright の Chromium を用意してください。'
        : 'デザインの撮影に失敗しました。公開対象の素材とページ構成を確認してください。'))
    })
  })
}

export async function runDesignReview(input: ReviewInput, form: FormData, signal: AbortSignal, page: ReviewPage = 'index'): Promise<ReviewResult[]> {
  const root = await mkdtemp(join(tmpdir(), 'lp-studio-review-'))
  const allowed = new Set<string>()
  async function write(path: string, content: string | Uint8Array) {
    const local = join(root, path)
    await mkdir(dirname(local), { recursive: true })
    await writeFile(local, content)
    allowed.add(path)
  }
  try {
    const savedImages = new Map<string, string>()
    for (const entry of input) {
      const assets = new Set(sectionsForPage(entry.project, page).filter(section => canRender(section) && hasPublishedContent(section))
        .flatMap(section => section.assetId ? [section.assetId] : []))
      const urls: Record<string, string> = {}
      for (const id of assets) {
        const asset = entry.project.assets[id]
        if (asset.purpose === 'reference') continue
        const file = form.get(id)
        if (!(file instanceof Blob) || file.size === 0 || file.size > 12_000_000) {
          throw new Error(`掲載画像「${asset.name}」を読み込めません。素材を再登録してください。`)
        }
        const path = assetPath(id, asset.mime)
        const saved = savedImages.get(id)
        if (saved && saved !== path) throw new Error('比較案間の画像形式が一致しません。')
        if (!saved) {
          const bytes = Buffer.from(await file.arrayBuffer())
          const metadata = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' }).metadata()
          if (metadata.format !== validFormats[asset.mime] || (metadata.pages ?? 1) !== 1) {
            throw new Error(`画像「${asset.name}」の形式と素材台帳が一致しません。`)
          }
          await write(path, bytes)
          savedImages.set(id, path)
        }
        urls[id] = path
      }
      await write(entry.id + '.html', renderPage(entry.project, urls, { page }))
    }
    await writeFile(join(root, 'review-input.json'), JSON.stringify({ files: [...allowed], ids: input.map(entry => entry.id) }))
    await launchReview(root, signal)
    const raw = await readFile(join(root, 'review-report.json'), 'utf8')
    const metrics = JSON.parse(raw) as Record<string, { desktop: ViewportMetrics; mobile: ViewportMetrics }>
    return await Promise.all(input.map(async ({ id, project }) => {
      const { desktop, mobile } = metrics[id]
      const [desktopImage, mobileImage] = await Promise.all(['desktop', 'mobile'].map(async viewport =>
        'data:image/webp;base64,' + (await readFile(join(root, `${id}-${viewport}.webp`))).toString('base64')))
      return {
        id, desktop: desktopImage, mobile: mobileImage,
        coverage: { desktop: desktop.screenshot, mobile: mobile.screenshot },
        ...evaluateVisuals(project, [mobile, desktop]),
      }
    }))
  } finally { await rm(root, { recursive: true, force: true }) }
}
