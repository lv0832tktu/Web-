import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { validateEnvironment } from '../environment'
import { providerConfigs, runProvider, Cancelled } from './providers'
import { editInputs, prepareOutpaint, renderImage, restoreUnmasked, verifiedRaster } from './quality'
import type { Job } from './schema'

const bucket = 'studio-image-results'
const settings = z.object({
  job: z.number().int().positive().max(100_000_000),
  project: z.number().int().positive().max(100_000_000),
  daily: z.number().int().positive().max(100_000_000),
})

export function generationConfig() {
  if (process.env.STUDIO_IMAGE_GENERATION_ENABLED !== 'true') return null
  const supabase = validateEnvironment({ SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY })
  const serviceKey = process.env.STUDIO_SUPABASE_SERVICE_KEY
  const users = z.array(z.uuid()).nonempty().safeParse(process.env.STUDIO_GENERATION_USER_IDS?.split(',').map(id => id.trim()) ?? [])
  const limits = settings.safeParse({
    job: Number(process.env.STUDIO_JOB_MAX_MICROUSD),
    project: Number(process.env.STUDIO_PROJECT_MAX_MICROUSD),
    daily: Number(process.env.STUDIO_DAILY_MAX_MICROUSD),
  })
  const providers = providerConfigs().filter(provider => limits.success && provider.cost <= limits.data.job)
  if (!supabase || !serviceKey || !users.success || !limits.success || !providers.length) return null
  return { supabase, serviceKey, users: users.data, limits: limits.data, providers }
}

export async function generationSession(request: Request) {
  const config = generationConfig()
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1]
  if (!config || !token || token.length > 8192) return null
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  const authentication = createClient(config.supabase.url, config.supabase.key, options)
  const { data, error } = await authentication.auth.getUser(token)
  if (error || !data.user || !config.users.includes(data.user.id)) return null
  const db = createClient(config.supabase.url, config.serviceKey, options)
  return { db, owner: data.user.id, ...config }
}
export type Session = NonNullable<Awaited<ReturnType<typeof generationSession>>>
export const jobFields = 'id,project_id,status,model,provider,estimate,plan,prompt,created_at,reserved_at,report,failure'

export type ImageInputs = { product?: Buffer; input?: Buffer; mask?: Buffer; guide?: Buffer }

export async function processGeneration(session: Session, job: Job, inputs: ImageInputs) {
  const { db, owner } = session
  const directory = `${owner}/${job.id}`
  const config = session.providers.find(provider => provider.id === job.provider && provider.model === job.model)
  const update = (values: Record<string, unknown>) => db.from('studio_image_jobs').update(values)
    .eq('owner_id', owner).eq('id', job.id).eq('status', 'running')
  const cancelled = async () => {
    const { data, error } = await db.from('studio_image_jobs').select('status').eq('owner_id', owner).eq('id', job.id).single()
    if (error) throw new Error('job lookup failed')
    return data.status !== 'running'
  }
  const storage = db.storage.from(bucket)
  const paths = [`${directory}/image.webp`, `${directory}/background.webp`]
  try {
    if (!config) throw new Error('provider configuration changed')
    const prepared = inputs.input && inputs.mask ? await editInputs(inputs.input, inputs.mask, job.plan.size)
      : inputs.input && job.plan.operation === 'outpaint' ? await prepareOutpaint(inputs.input, job.plan.size) : null
    const guide = inputs.guide && await (await verifiedRaster(inputs.guide)).rotate().resize(1024, 1024,
      { fit: 'inside', withoutEnlargement: true }).png().toBuffer()
    const generated = await runProvider(config, job.plan, job.prompt, { ...prepared, guide }, {
      cancelled,
      submitted: async id => {
        const { error } = await update({ provider_job_id: id })
        if (error) throw new Error('job update failed')
      },
    })
    if (await cancelled()) throw new Cancelled()
    const background = prepared ? await restoreUnmasked(prepared.input!, prepared.mask!, generated) : generated
    const result = await renderImage(background, job.plan, inputs.product)
    const { data: earlier } = await db.from('studio_image_jobs').select('report')
      .eq('owner_id', owner).eq('project_id', job.project_id).eq('status', 'succeeded').limit(40)
    if (earlier?.some(row => row.report?.sha256 === result.report.sha256)) result.report.warnings.push('このプロジェクトの出力と同一の画像です。')
    for (const [index, bytes] of [result.output, result.background].entries()) {
      const { error } = await storage.upload(paths[index], bytes, { contentType: 'image/webp', upsert: false })
      if (error) throw new Error('image storage failed')
    }
    const { data, error } = await update({ status: 'succeeded', report: result.report }).select('id')
    if (error || !data?.length) throw new Error('job completion not confirmed')
  } catch (error) {
    if (!(error instanceof Cancelled)) {
      await update({ status: 'failed', failure: '生成または保存を完了できませんでした。入力とプロバイダーの履歴を確認してください。' })
    }
    const current = await db.from('studio_image_jobs').select('status')
      .eq('owner_id', owner).eq('id', job.id).maybeSingle()
    if (current.data?.status === 'failed' || current.data?.status === 'cancelled') {
      await storage.remove(paths)
    }
  }
}

export async function jobImage(session: Session, id: string, background: boolean) {
  const { data } = await session.db.from('studio_image_jobs').select('status')
    .eq('owner_id', session.owner).eq('id', id).maybeSingle()
  if (data?.status !== 'succeeded') return null
  const { data: image } = await session.db.storage.from(bucket).download(
    `${session.owner}/${id}/${background ? 'background' : 'image'}.webp`,
  )
  return image
}
