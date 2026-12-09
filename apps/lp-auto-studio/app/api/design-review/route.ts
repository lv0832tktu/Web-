import { maxUpload, reserveDelivery } from '../../../lib/delivery/worker'
import { publishedPages } from '../../../lib/delivery/site'
import { limitedBody } from '../../../lib/request-body'
import { reviewIdSchema, reviewInputSchema, reviewPageSchema, type ReviewResponse } from '../../../lib/design/review-schema'
import { runDesignReview } from '../../../lib/design/review-worker'
import { evaluateWithVision, visionConfig } from '../../../lib/design/review-vision'

export const runtime = 'nodejs'
export const maxDuration = 160
const noStore = { 'Cache-Control': 'no-store' }
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers: noStore })
const enabled = () => process.env.STUDIO_DELIVERY_ENABLED === 'true' || !!process.env.STUDIO_CHROMIUM

export function GET() {
  return Response.json({ enabled: enabled(), vision: enabled() && !!visionConfig() }, { headers: noStore })
}

export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  if (!enabled()) return error('撮影ワーカーが未設定です。', 503)
  const release = reserveDelivery()
  if (!release) return error('別の品質検査・撮影を実行中です。', 429)
  try {
    const contentType = request.headers.get('content-type') ?? ''
    if (!contentType.startsWith('multipart/form-data;')) return new Response(null, { status: 415 })
    const bytes = await limitedBody(request, maxUpload)
    const form = await new Response(Uint8Array.from(bytes), { headers: { 'Content-Type': contentType } }).formData()
    const raw = form.get('projects')
    if (typeof raw !== 'string' || raw.length > 2_000_000) return error('比較対象の内容・容量を確認してください。', 400)
    let json: unknown
    try { json = JSON.parse(raw) } catch { return error('比較対象の形式が正しくありません。', 400) }
    const input = reviewInputSchema.safeParse(json)
    if (!input.success) return error('比較対象は重複のない1〜4案を指定してください。', 400)

    const page = reviewPageSchema.safeParse(form.get('page') ?? 'index')
    if (!page.success || !input.data.every(entry => publishedPages(entry.project).some(candidate => candidate === page.data))) {
      return error('すべての比較案に掲載されているページを選択してください。', 400)
    }

    const visionId = form.get('visionId')
    const config = visionId ? visionConfig() : null
    if (visionId) {
      if (form.get('approveVision') !== 'yes') return error('画像認識AIへの画像送信を承認してください。', 403)
      if (!reviewIdSchema.safeParse(visionId).success || !input.data.some(entry => entry.id === visionId)) {
        return error('AIレビュー対象が見つかりません。', 400)
      }
      if (!config) return error('ローカル画像認識AIのモデルが未設定です。', 503)
    }
    const reviews = await runDesignReview(input.data, form, request.signal, page.data)
    const result: ReviewResponse = { reviews }
    if (config) {
      const selected = reviews.find(review => review.id === visionId)
      if (selected) {
        try { result.vision = await evaluateWithVision(selected, config, request.signal) }
        catch { result.visionError = '画像認識AIの応答が得られませんでした。画像認識モデルがローカルで稼働しているか確認してください。' }
      }
    }
    return Response.json(result, { headers: noStore })
  } catch (cause) {
    return cause instanceof RangeError
      ? error('比較対象の画像は合計約28 MB以内にしてください。', 413)
      : error(cause instanceof Error ? cause.message : 'デザインレビューに失敗しました。', 422)
  } finally { release() }
}
