import { z } from 'zod'
import { projectSchema } from '../../../lib/contracts'
import { limitedBody } from '../../../lib/request-body'
import { readRuntime, runtimeFiles } from '../../../lib/delivery/vendors'
import { maxUpload, renderDelivery, reserveDelivery } from '../../../lib/delivery/worker'

export const runtime = 'nodejs'
export const maxDuration = 180
const noStore = { 'Cache-Control': 'no-store' }
const output = z.enum(['qa', 'zip'])
const canon = z.url({ protocol: /^https?$/ }).max(1500).transform(value => {
  const url = new URL(value)
  if (url.username || url.password || url.search || url.hash) return ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url.href
}).refine(Boolean)

export async function GET(request: Request) {
  const file = new URL(request.url).searchParams.get('runtime')
  if (!file) return Response.json({
    enabled: process.env.STUDIO_DELIVERY_ENABLED === 'true' || !!process.env.STUDIO_CHROMIUM,
  }, { headers: noStore })
  const result = z.enum(runtimeFiles).safeParse(file)
  if (!result.success) return new Response(null, { status: 404 })
  try {
    const data = await readRuntime(result.data)
    return new Response(Uint8Array.from(data), { headers: {
      'Content-Type': result.data.endsWith('.js') ? 'text/javascript' : 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff',
    } })
  } catch { return new Response(null, { status: 503 }) }
}

export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  if (process.env.STUDIO_DELIVERY_ENABLED !== 'true' && !process.env.STUDIO_CHROMIUM) {
    return Response.json({ error: 'このサーバーでは画像出力ワーカーが無効です。基本 ZIP を利用できます。' }, { status: 503 })
  }
  const kind = output.safeParse(new URL(request.url).searchParams.get('action'))
  if (!kind.success) return new Response(null, { status: 400 })
  const release = reserveDelivery()
  if (!release) return Response.json({ error: '別の品質検査・撮影を実行中です。' }, { status: 429 })
  try {
    const contentType = request.headers.get('content-type') ?? ''
    if (!contentType.startsWith('multipart/form-data;')) return new Response(null, { status: 415 })
    const bytes = await limitedBody(request, maxUpload)
    const form = await new Response(Uint8Array.from(bytes), { headers: { 'Content-Type': contentType } }).formData()
    const raw = form.get('project')
    if (typeof raw !== 'string' || raw.length > 2_000_000) return new Response(null, { status: 400 })
    let json: unknown
    try { json = JSON.parse(raw) } catch { return new Response(null, { status: 400 }) }
    const project = projectSchema.safeParse(json)
    if (!project.success) return Response.json({ error: 'プロジェクトの形式を確認してください。' }, { status: 400 })
    const canonical = form.get('canonical')
    const base = canonical ? canon.safeParse(canonical) : undefined
    if (base && !base.success) return Response.json({ error: '公開先には HTTP または HTTPS のサイトURLを入力してください。' }, { status: 400 })
    const result = await renderDelivery(project.data, form, {
      action: kind.data, canonical: base?.data, external: form.get('external') === 'yes',
    })
    return result.body
      ? new Response(result.body, { headers: { ...noStore, 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="lp-auto-studio-delivery.zip"' } })
      : Response.json(result.report, { headers: noStore })
  } catch (error) {
    return error instanceof RangeError
      ? Response.json({ error: '書き出し対象の画像は合計約28 MB以内にしてください。' }, { status: 413 })
      : Response.json({ error: error instanceof Error ? error.message : '品質検査・画像出力を完了できませんでした。' },
        { status: 422, headers: noStore })
  } finally { release() }
}
