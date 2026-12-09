import { after } from 'next/server'
import { z } from 'zod'
import { generationPlan, jobSchema } from '../../../lib/generation/schema'
import { buildPrompt } from '../../../lib/generation/prompt'
import { generationConfig, generationSession, jobFields, jobImage, processGeneration, type ImageInputs } from '../../../lib/generation/service'
import { editInputs, hasCutout, verifiedRaster } from '../../../lib/generation/quality'
import { cancelReplicate } from '../../../lib/generation/providers'
import { limitedBody } from '../../../lib/request-body'

export const runtime = 'nodejs'
export const maxDuration = 240
const noStore = { 'Cache-Control': 'no-store' }
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: noStore })
const bad = (message: string, status = 400) => json({ error: message }, status)
const sameSite = (request: Request) => request.headers.get('sec-fetch-site') !== 'cross-site'

export async function GET(request: Request) {
  if (!sameSite(request)) return bad('許可されていません。', 403)
  const params = new URL(request.url).searchParams
  const config = generationConfig()
  if (params.has('capabilities')) return json({ enabled: !!config, providers: config?.providers.map(provider => ({
    id: provider.id, model: provider.model, edit: provider.editing, reference: provider.editing, outpaint: provider.editing, cost: provider.cost,
  })) ?? [] })
  const session = await generationSession(request)
  if (!session) return bad('許可された Supabase セッションが必要です。', 401)
  const id = z.uuid().safeParse(params.get('id'))
  if (id.success && (params.has('image') || params.has('background'))) {
    const image = await jobImage(session, id.data, params.has('background'))
    return image ? new Response(image, { headers: { ...noStore, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' } })
      : bad('画像が見つかりません。', 404)
  }
  if (id.success) {
    const { data, error } = await session.db.from('studio_image_jobs').select(jobFields)
      .eq('owner_id', session.owner).eq('id', id.data).maybeSingle()
    return data && !error ? json(data) : bad('ジョブが見つかりません。', 404)
  }
  const project = z.uuid().safeParse(params.get('project'))
  if (!project.success) return bad('プロジェクト ID を確認してください。')
  const { data, error } = await session.db.from('studio_image_jobs').select(jobFields)
    .eq('owner_id', session.owner).eq('project_id', project.data).order('created_at', { ascending: false }).limit(18)
  return error ? bad('履歴を取得できません。', 503) : json(data)
}

export async function POST(request: Request) {
  if (!sameSite(request)) return bad('許可されていません。', 403)
  const session = await generationSession(request)
  if (!session) return bad('画像生成が無効か、許可された Supabase セッションがありません。', 401)
  const action = new URL(request.url).searchParams.get('action')
  if (action === 'quote') {
    let parsed
    try {
      const bytes = await limitedBody(request, 15_000)
      parsed = generationPlan.safeParse(JSON.parse(new TextDecoder().decode(bytes)))
    } catch { return bad('入力内容を確認してください。') }
    if (!parsed.success) return bad('承認済み企画と入力内容を確認してください。')
    const plan = parsed.data
    const provider = session.providers.find(candidate => candidate.id === plan.provider)
    if (!provider || (plan.operation === 'edit' && (!provider.editing || !plan.revision.trim())) ||
      (plan.operation === 'outpaint' && !provider.editing) ||
      (plan.referenceGuide && (!provider.editing || ['edit', 'outpaint'].includes(plan.operation)))) return bad('選択したサービス・編集条件を確認してください。')
    if (plan.workflowBudget && provider.cost > plan.workflowBudget) return bad('制作予算を超えています。', 409)
    const { data, error } = await session.db.from('studio_image_jobs')
      .insert({
        owner_id: session.owner, project_id: plan.projectId, provider: provider.id,
        model: provider.model, estimate: provider.cost, plan, prompt: buildPrompt(plan),
      }).select(jobFields).single()
    return error ? bad('見積もりを保存できません。', 503) : json(data)
  }

  const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return bad('ジョブ ID を確認してください。')
  const { db, owner } = session
  const { data } = await db.from('studio_image_jobs').select(jobFields + ',provider_job_id')
    .eq('owner_id', owner).eq('id', id.data).maybeSingle()
  const parsed = jobSchema.safeParse(data)
  if (!parsed.success) return bad('ジョブが見つかりません。', 404)
  const job = parsed.data
  if (action === 'cancel') {
    const { data: cancelled, error } = await db.from('studio_image_jobs').update({ status: 'cancelled' })
      .eq('id', job.id).eq('owner_id', owner).in('status', ['quoted', 'running']).select('id').maybeSingle()
    if (error || !cancelled) return bad('キャンセル可能な状態ではありません。', 409)
    const config = session.providers.find(provider => provider.id === 'replicate')
    const prediction = (data as unknown as { provider_job_id?: string })?.provider_job_id
    if (job.provider === 'replicate' && config && prediction) {
      after(() => cancelReplicate(config.key, prediction).catch(() => {}))
    }
    return json({ status: 'cancelled' })
  }
  if (action !== 'start' || job.status !== 'quoted') return bad('実行できる見積もりがありません。', 409)
  if (!session.providers.some(provider => provider.id === job.provider && provider.model === job.model && provider.cost === job.estimate)) {
    return bad('設定が変わりました。見積もりを取り直してください。', 409)
  }
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.startsWith('multipart/form-data;')) return bad('承認内容を確認してください。')
  let inputs: ImageInputs = {}
  try {
    const bytes = await limitedBody(request, 4_200_000)
    const form = await new Response(Uint8Array.from(bytes), { headers: { 'Content-Type': contentType } }).formData()
    if (form.get('approve') !== 'yes' || form.get('approvedEstimate') !== String(job.estimate)) return bad('見積額への明示承認が必要です。')
    const read = async (key: string) => {
      const file = form.get(key)
      return file instanceof Blob && file.size ? Buffer.from(await file.arrayBuffer()) : undefined
    }
    inputs = { product: await read('product'), input: await read('input'), mask: await read('mask'), guide: await read('guide') }
    if (!!job.plan.referenceGuide !== !!inputs.guide || (inputs.guide && form.get('referenceApproved') !== 'yes')) {
      return bad('生成サービスに送る参考画像と利用許諾を確認してください。')
    }
    if (inputs.guide) await verifiedRaster(inputs.guide)
    if (job.plan.package !== !!inputs.product) return bad('合成する透過商品画像を確認してください。')
    if (inputs.product) {
      const image = await verifiedRaster(inputs.product, true)
      if (!await hasCutout(image)) throw new Error('invalid cutout')
    }
    if (job.plan.operation === 'edit') {
      if (!inputs.input || !inputs.mask) return bad('背景画像と同寸の透過 PNG マスクが必要です。')
      await editInputs(inputs.input, inputs.mask, job.plan.size)
    } else if (job.plan.operation === 'outpaint') {
      if (!inputs.input || inputs.mask || inputs.guide) return bad('拡張する元の背景画像を選択してください。')
      await verifiedRaster(inputs.input)
    } else if (inputs.input || inputs.mask) return bad('入力画像は部分修正で使用してください。')
  } catch (error) {
    return error instanceof RangeError ? bad('画像の転送容量は合計 4.2 MB までです。', 413)
      : bad('透過画像・マスクの形式、背景との寸法、容量を確認してください。')
  }
  const { data: reserved, error } = await db.rpc('studio_reserve_creative_generation', {
    p_owner: owner, p_job: job.id, p_job_cap: session.limits.job,
    p_project_cap: Math.min(session.limits.project, job.plan.workflowBudget ?? session.limits.project), p_daily_cap: session.limits.daily,
  })
  if (error || !reserved) return bad('予算・セクションの実行回数（最大12回）・見積もり期限・実行中のジョブを確認してください。', 409)
  after(() => processGeneration(session, job, inputs))
  return json({ id: job.id, status: 'running' }, 202)
}
