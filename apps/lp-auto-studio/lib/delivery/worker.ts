import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import { Zip, ZipPassThrough } from 'fflate'
import { createReadStream } from 'node:fs'
import type { Project } from '../contracts'
import type { ResponsiveImages } from '../renderer'
import { assetPath, buildSiteFiles, libraryNeeds, publishedAssets, publishedPages, type SiteFiles } from './site'
import { vendors } from './vendors'
import { inspectContent, type QualityReport } from './quality'
import { publicReader } from '../research/public-fetch'

export const maxUpload = 30_000_000
const activeSlot = globalThis as typeof globalThis & { studioDeliveryBusy?: boolean }

export function reserveDelivery() {
  if (activeSlot.studioDeliveryBusy) return null
  activeSlot.studioDeliveryBusy = true
  return () => { activeSlot.studioDeliveryBusy = false }
}

export function safeChildEnvironment() {
  const keys = ['PATH', 'SYSTEMROOT', 'WINDIR', 'USERPROFILE', 'LOCALAPPDATA', 'HOME', 'TMPDIR', 'TEMP',
    'TMP', 'LD_LIBRARY_PATH', 'XDG_RUNTIME_DIR', 'LANG', 'PLAYWRIGHT_BROWSERS_PATH', 'STUDIO_CHROMIUM']
  return { NODE_ENV: 'production', ...Object.fromEntries(keys.flatMap(key => process.env[key] ? [[key, process.env[key]]] : [])) } as NodeJS.ProcessEnv
}

async function runBrowser(root: string, action: 'qa' | 'zip') {
  await new Promise<void>((resolve, reject) => {
    const command = join(process.cwd(), 'worker', 'delivery.mjs')
    const child = spawn(process.execPath, [command, root, action], {
      cwd: process.cwd(), env: safeChildEnvironment(), stdio: ['ignore', 'ignore', 'pipe'],
      signal: AbortSignal.timeout(145_000), windowsHide: true,
    })
    let errorLog = ''
    child.stderr.on('data', chunk => { errorLog = (errorLog + String(chunk)).slice(-4000) })
    child.on('error', () => reject(new Error('Playwright の処理がタイムアウトするか、実行できませんでした。')))
    child.on('exit', code => {
      if (code === 0) resolve()
      else {
        if (errorLog.includes('STUDIO_PREVIEW_BUDGET')) {
          reject(new Error('画像プレビューの合計が90 MBを超えました。基本 ZIP またはページを分けた納品を利用してください。'))
          return
        }
        const executableMissing = /executable doesn.t exist|failed to launch|error while loading shared libraries|ENOENT/i.test(errorLog)
        if (!executableMissing) console.error('LP Studio delivery worker failed:', errorLog)
        reject(new Error(executableMissing
          ? 'Chromium を起動できません。Playwright の Chromium をインストールするか、サーバーで STUDIO_CHROMIUM を設定してください。'
          : 'Playwright による品質検査・画像出力を完了できませんでした。ページとサイト素材を確認してください。'))
      }
    })
  })
}

async function officialLinks(urls: string[], enabled: boolean, report: QualityReport) {
  if (!urls.length) return
  if (!enabled) {
    report.findings.push({ code: 'external-unchecked', severity: 'warning', message: `外部リンク ${urls.length} 件の到達確認は省略しました。` })
    return
  }
  const signal = AbortSignal.timeout(12_000)
  const read = publicReader(signal)
  const known = urls.slice(0, 12)
  for (let offset = 0; offset < known.length; offset += 3) {
    await Promise.all(known.slice(offset, offset + 3).map(async url => {
      try { await read(url, 'link') }
      catch (failure) {
        const missing = failure instanceof Error && failure.message === '公開 URL が見つかりません。'
        report.findings.push({ code: missing ? 'external-broken' : 'external-unavailable', severity: missing ? 'error' : 'warning',
          message: `${missing ? '外部リンクが見つかりません。' : '外部リンクの到達を確認できません。'} ${url}` })
      }
    }))
  }
  if (urls.length > known.length) report.findings.push({ code: 'external-limit', severity: 'warning',
    message: `外部リンクのうち ${urls.length - known.length} 件は検査上限を超えています。` })
}

export async function renderDelivery(project: Project, form: FormData, options: {
  action: 'qa' | 'zip'; canonical?: string; external: boolean
}) {
  const root = await mkdtemp(join(tmpdir(), 'lp-studio-delivery-'))
  let ownsDirectory = true
  try {
    const supplied: SiteFiles = await vendors(libraryNeeds(project))
    const images: ResponsiveImages = {}
    for (const id of publishedAssets(project)) {
      const asset = project.assets[id]
      const file = form.get(id)
      if (!(file instanceof Blob) || file.size < 1 || file.size > 12_000_000) {
        throw new Error(`画像「${asset.name}」を読み込めません。再アップロードしてください。`)
      }
      if (asset.purpose === 'reference') throw new Error('分析専用の参考画像を掲載できません。素材を差し替えてください。')
      const bytes = Buffer.from(await file.arrayBuffer())
      const raster = sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
      const meta = await raster.metadata()
      const allowed: Record<string, string> = { jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'heif' }
      if (meta.format !== allowed[asset.mime.split('/')[1]] || (meta.pages ?? 1) !== 1) {
        throw new Error(`画像「${asset.name}」の形式と素材台帳が一致しません。`)
      }
      supplied[assetPath(id, asset.mime)] = bytes
      const nativeWidth = meta.orientation && meta.orientation >= 5 ? meta.height! : meta.width!
      const widths = [...new Set([Math.min(nativeWidth, 480), Math.min(nativeWidth, 960), Math.min(nativeWidth, 1440)])]
      images[id] = []
      for (const width of widths) {
        const path = `assets/${id}-${width}w.webp`
        supplied[path] = await raster.clone().rotate().resize({ width, withoutEnlargement: true })
          .webp({ quality: 88, lossless: !!asset.generation?.review.productComposite }).toBuffer()
        images[id].push({ width, path })
      }
    }
    const files = buildSiteFiles(project, supplied, options.canonical, images)
    for (const [path, bytes] of Object.entries(files)) {
      const local = join(root, path)
      await mkdir(dirname(local), { recursive: true })
      await writeFile(local, bytes)
    }
    const pages = publishedPages(project).map(page => page + '.html')
    await writeFile(join(root, 'worker-input.json'), JSON.stringify({ pages, files: Object.keys(files) }))
    await runBrowser(root, options.action)
    const worker = JSON.parse(await readFile(join(root, 'worker-report.json'), 'utf8')) as QualityReport & { external: string[] }
    const { external, ...report } = worker
    const issues = inspectContent(project)
    report.findings.unshift(...issues)
    await officialLinks(external, options.external, report)
    if (options.action === 'qa') return { report }
    await writeFile(join(root, 'quality-report.json'), JSON.stringify(report, null, 2))
    const paths = [...Object.keys(files), ...report.files, 'quality-report.json']
    const body = archiveStream(root, paths)
    ownsDirectory = false
    return { report, body }
  } finally {
    if (ownsDirectory) await rm(root, { recursive: true, force: true })
  }
}

function archiveStream(root: string, paths: string[]) {
  let abort = false
  let index = 0
  let zip: Zip | undefined
  let iterator: AsyncIterator<Buffer | string> | null = null
  let stored: InstanceType<typeof ZipPassThrough> | null = null
  const cleanup = () => rm(root, { recursive: true, force: true }).catch(() => {})
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, last) => {
        if (abort) return
        if (error) { controller.error(error); void cleanup() }
        else {
          controller.enqueue(chunk)
          if (last) { controller.close(); void cleanup() }
        }
      })
    },
    async pull(controller) {
      if (abort) return
      try {
        if (!iterator) {
          const path = paths[index++]
          if (!path) { zip!.end(); return }
          stored = new ZipPassThrough(path)
          zip!.add(stored)
          iterator = createReadStream(join(root, path))[Symbol.asyncIterator]()
        }
        const chunk = await iterator.next()
        if (!abort && chunk.done) {
          stored!.push(new Uint8Array(0), true)
          iterator = null
        } else if (!abort) {
          stored!.push(Uint8Array.from(chunk.value as Buffer))
        }
      } catch (error) {
        controller.error(error)
        void cleanup()
      }
    },
    async cancel() {
      abort = true
      await iterator?.return?.()
      zip?.terminate()
      await cleanup()
    },
  })
}
