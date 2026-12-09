import type { GenerationPlan, Provider } from './schema'

type ProviderConfig = { id: Provider; model: string; key: string; cost: number; editing: boolean }
type Hooks = { submitted: (id: string) => Promise<void>; cancelled: () => Promise<boolean> }
type Inputs = { input?: Buffer; mask?: Buffer; guide?: Buffer }
export class Cancelled extends Error {}

export function providerConfigs(): ProviderConfig[] {
  const configs: ProviderConfig[] = []
  const openaiModel = process.env.STUDIO_OPENAI_IMAGE_MODEL?.trim() ?? ''
  const openaiCost = Number(process.env.STUDIO_OPENAI_IMAGE_MAX_MICROUSD)
  const openaiKey = process.env.OPENAI_API_KEY
  if (/^gpt-image-[a-z0-9.-]+$/.test(openaiModel) && openaiKey && Number.isSafeInteger(openaiCost) && openaiCost > 0) {
    configs.push({ id: 'openai', model: openaiModel, key: openaiKey, cost: openaiCost, editing: true })
  }
  const flux = process.env.STUDIO_REPLICATE_FLUX_MODEL?.trim() ?? ''
  const fluxCost = Number(process.env.STUDIO_REPLICATE_IMAGE_MAX_MICROUSD)
  const replicateKey = process.env.REPLICATE_API_TOKEN
  if (/^[a-z0-9_-]+\/[a-z0-9_-]*flux[a-z0-9_.-]*$/.test(flux) && replicateKey && Number.isSafeInteger(fluxCost) && fluxCost > 0) {
    configs.push({ id: 'replicate', model: flux, key: replicateKey, cost: fluxCost, editing: false })
  }
  return configs
}

async function responseJSON(response: Response) {
  if (!response.ok) throw new Error('provider response failed')
  return response.json()
}

async function openai(config: ProviderConfig, plan: GenerationPlan, prompt: string, inputs: Inputs) {
  const common = { model: config.model, prompt, size: plan.size, quality: 'high', n: 1, output_format: 'png' }
  const headers = new Headers({ Authorization: `Bearer ${config.key}` })
  let body: FormData | string
  const input = inputs.input ?? inputs.guide
  const editing = !!input
  if (input) {
    body = new FormData()
    Object.entries(common).forEach(([key, value]) => (body as FormData).append(key, String(value)))
    body.append('image', new Blob([Uint8Array.from(input)], { type: 'image/png' }), 'background.png')
    if (inputs.mask) body.append('mask', new Blob([Uint8Array.from(inputs.mask)], { type: 'image/png' }), 'mask.png')
  } else {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(common)
  }
  const result = await responseJSON(await fetch(`https://api.openai.com/v1/images/${editing ? 'edits' : 'generations'}`, {
    method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(150_000),
  }))
  const base64 = result.data?.[0]?.b64_json
  if (typeof base64 !== 'string' || base64.length > 32_000_000) throw new Error('invalid image response')
  return Buffer.from(base64, 'base64')
}

const replicateUrl = 'https://api.replicate.com/v1'
const token = (key: string) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' })
const predictionId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]{10,64}$/.test(value)

export async function cancelReplicate(key: string, id: string) {
  if (!predictionId(id)) return
  await fetch(`${replicateUrl}/predictions/${id}/cancel`, {
    method: 'POST', headers: token(key), redirect: 'error', signal: AbortSignal.timeout(10_000),
  })
}

async function download(url: string) {
  const location = new URL(url)
  if (location.protocol !== 'https:' || location.username || location.password || location.port ||
      !(location.hostname === 'replicate.delivery' || location.hostname.endsWith('.replicate.delivery'))) {
    throw new Error('provider asset host not recognized')
  }
  const response = await fetch(location, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
  if (!response.ok || !response.body || !/^image\//.test(response.headers.get('content-type') ?? '')) throw new Error('invalid provider image')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      size += result.value.length
      if (size > 20_000_000) throw new Error('provider image too large')
      chunks.push(result.value)
    }
  } finally { await reader.cancel() }
  return Buffer.concat(chunks)
}

async function replicate(config: ProviderConfig, plan: GenerationPlan, prompt: string, hooks: Hooks) {
  const aspect = { '1536x1024': '3:2', '1024x1024': '1:1', '1024x1536': '2:3' }[plan.size]
  const created = await responseJSON(await fetch(`${replicateUrl}/models/${config.model}/predictions`, {
    method: 'POST', headers: token(config.key), redirect: 'error', signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ input: { prompt, aspect_ratio: aspect, output_format: 'webp' } }),
  }))
  if (!predictionId(created.id)) throw new Error('missing prediction identifier')
  if (typeof created.id === 'string') await hooks.submitted(created.id)
  for (let attempt = 0; attempt < 42; attempt++) {
    if (await hooks.cancelled()) {
      await cancelReplicate(config.key, created.id)
      throw new Cancelled()
    }
    const prediction = await responseJSON(await fetch(`${replicateUrl}/predictions/${created.id}`, {
      headers: token(config.key), redirect: 'error', signal: AbortSignal.timeout(10_000),
    }))
    if (prediction.status === 'succeeded') {
      const url = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output
      if (typeof url !== 'string') throw new Error('invalid prediction output')
      return download(url)
    }
    if (['failed', 'canceled', 'aborted'].includes(prediction.status)) throw new Error('prediction did not succeed')
    await new Promise(resolve => setTimeout(resolve, 2500))
  }
  await cancelReplicate(config.key, created.id)
  throw new Error('prediction timed out')
}

export async function runProvider(config: ProviderConfig, plan: GenerationPlan, prompt: string, inputs: Inputs, hooks: Hooks) {
  if (await hooks.cancelled()) throw new Cancelled()
  if (['edit', 'outpaint'].includes(plan.operation) && (!config.editing || !inputs.input || !inputs.mask)) throw new Error('editing unsupported')
  if (plan.referenceGuide && (!config.editing || !inputs.guide || inputs.input)) throw new Error('image reference unsupported')
  return config.id === 'openai' ? openai(config, plan, prompt, inputs) : replicate(config, plan, prompt, hooks)
}
