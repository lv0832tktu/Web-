'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { z } from 'zod'
import type { Asset, Project, Section } from '../lib/contracts'
import { dollars, generationPlan, jobSchema, roles, sizes, type GenerationPlan, type Job, type Provider } from '../lib/generation/schema'
import { library } from '../lib/library'
import { readImage } from '../lib/storage'

const capabilitySchema = z.object({
  enabled: z.boolean(),
  providers: z.array(z.object({ id: generationPlan.shape.provider, model: z.string(), edit: z.boolean(), reference: z.boolean().optional(), outpaint: z.boolean().optional(), cost: z.number() })),
})
type Capabilities = z.infer<typeof capabilitySchema>
type Box = { x: number; y: number; width: number; height: number }
const rolesLabel: Record<GenerationPlan['role'], string> = {
  hero: 'ヒーロー', 'still-life': '商品広告写真', ingredient: '素材マクロ', texture: 'テクスチャ',
  lifestyle: '利用シーン', portrait: 'ポートレート', background: '背景', illustration: 'イラスト',
  'luxury-background': '高級感のある背景', liquid: '液体・水滴・透明感', usage: '商品使用シーン',
  scientific: '科学・素材の説明図（文字なし）', decorative: '装飾グラフィック',
}
const sectionRoles: Partial<Record<Section['type'], GenerationPlan['role']>> = {
  Hero: 'hero', IngredientFeature: 'ingredient', IngredientGrid: 'ingredient',
  EditorialImageText: 'still-life', Lifestyle: 'lifestyle', CampaignBanner: 'background',
  BrandStory: 'lifestyle', HowToUse: 'usage', ProductDetails: 'still-life',
}
const statuses = { quoted: '見積もり', running: '生成中', succeeded: 'レビュー待ち', failed: '失敗', cancelled: 'キャンセル' }

async function api(token: string, query: string, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch('/api/generation?' + query, { ...init, headers, cache: 'no-store' })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error ?? '画像ジョブを処理できませんでした。')
  }
  return response
}

function useImageUrl(image: Blob | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!image) { setUrl(''); return }
    const created = URL.createObjectURL(image)
    setUrl(created)
    return () => URL.revokeObjectURL(created)
  }, [image])
  return url
}

async function makeMask(background: Blob, box: Box) {
  const bitmap = await createImageBitmap(background)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const drawing = canvas.getContext('2d')
    if (!drawing) throw new Error('マスクを作成できません。')
    drawing.fillRect(0, 0, canvas.width, canvas.height)
    drawing.clearRect(canvas.width * box.x / 100, canvas.height * box.y / 100,
      canvas.width * box.width / 100, canvas.height * box.height / 100)
    const mask = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!mask) throw new Error('マスクを作成できません。')
    return mask
  } finally { bitmap.close() }
}

function ComparedImage({ image, label }: { image: Blob; label: string }) {
  const url = useImageUrl(image)
  return url ? <img className="creative-preview" src={url} alt={label} /> : null
}

export function GenerationPanel({ project, section, apply, retainCutout, initialRevision = '', editImage }: {
  project: Project; section: Section
  initialRevision?: string
  editImage: (image: Blob) => void
  retainCutout: (file: File) => Promise<string>
  apply: (sectionId: string, file: File, details: NonNullable<Asset['generation']>, alt: string, license: string) => Promise<void>
}) {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null)
  const [token, setToken] = useState('')
  const [provider, setProvider] = useState<Provider>('openai')
  const [operation, setOperation] = useState<GenerationPlan['operation']>('generate')
  const [role, setRole] = useState<GenerationPlan['role']>(sectionRoles[section.type] ?? 'still-life')
  const [size, setSize] = useState<GenerationPlan['size']>(section.variant === 'split' || section.variant === 'reverse' ? '1024x1536' : '1536x1024')
  const [subject, setSubject] = useState([
    project.research?.productName || project.name,
    library[section.type].label,
    section.heading && section.heading !== project.name ? section.heading : '',
  ].filter(Boolean).join(' · ').slice(0, 1000))
  const [revision, setRevision] = useState(initialRevision.slice(0, 600))
  const [guide, setGuide] = useState<File | null>(null)
  const [guideApproved, setGuideApproved] = useState(false)
  const [comparisons, setComparisons] = useState<{ job: Job; image: Blob }[]>([])
  const [productId, setProductId] = useState('')
  const [productFile, setProductFile] = useState<File | null>(null)
  const [packageRights, setPackageRights] = useState(false)
  const [background, setBackground] = useState<Blob | null>(null)
  const [mask, setMask] = useState<File | null>(null)
  const [box, setBox] = useState<Box>({ x: 35, y: 35, width: 30, height: 30 })
  const [focal, setFocal] = useState<GenerationPlan['focal']>('right')
  const [scale, setScale] = useState(60)
  const [jobs, setJobs] = useState<Job[]>([])
  const [job, setJob] = useState<Job | null>(null)
  const [quote, setQuote] = useState<Job | null>(null)
  const [approved, setApproved] = useState(false)
  const [image, setImage] = useState<Blob | null>(null)
  const [reviewed, setReviewed] = useState(false)
  const [alt, setAlt] = useState('')
  const [license, setLicense] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const imageUrl = useImageUrl(image)
  const backgroundUrl = useImageUrl(background)
  const brief = project.research?.creative
  const creative = brief && project.design ? {
    ...brief,
    artDirection: (`採用デザイン「${project.design.name}」。${brief.artDirection}`).slice(0, 1000),
    palette: [project.theme.background, project.theme.surface, project.theme.accent],
  } : brief
  const configured = capabilities?.providers.find(item => item.id === provider)
  const fileChange = (event: ChangeEvent<HTMLInputElement>) => event.currentTarget.files?.[0] ?? null

  useEffect(() => {
    api('', 'capabilities').then(async response => {
      const data = capabilitySchema.parse(await response.json())
      setCapabilities(data)
      if (data.providers[0]) setProvider(data.providers[0].id)
    }).catch(() => setError('画像サービスの設定を確認できません。'))
  }, [])

  useEffect(() => {
    if (job?.status !== 'running') return
    let stopped = false
    const interval = window.setInterval(async () => {
      try {
        const response = await api(token, 'id=' + job.id)
        const next = jobSchema.parse(await response.json())
        if (stopped) return
        setJob(next)
        setJobs(list => list.map(item => item.id === next.id ? next : item))
      } catch { if (!stopped) setError('ジョブを確認できません。セッションを確認してください。') }
    }, 2000)
    return () => { stopped = true; window.clearInterval(interval) }
  }, [job?.id, job?.status, token])

  useEffect(() => {
    setImage(null)
    setReviewed(false)
    setAlt('')
    setLicense('')
    if (!job || job.status !== 'succeeded') return
    let stopped = false
    void api(token, 'image&id=' + job.id).then(response => response.blob()).then(blob => {
      if (!stopped) setImage(blob)
    }).catch(() => { if (!stopped) setError('レビュー画像を読み込めません。') })
    return () => { stopped = true }
  }, [job?.id, job?.status, token])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    setFeedback('')
    try { await task() }
    catch (reason) { setError(reason instanceof Error ? reason.message : '画像ジョブを処理できませんでした。') }
    finally { setBusy(false) }
  }

  async function history() {
    const response = await api(token, 'project=' + project.id)
    const entries = z.array(jobSchema).parse(await response.json())
    const list = entries.filter(item => item.plan.sectionId === section.id)
    setJobs(list)
    setJob(list.find(item => item.status !== 'quoted') ?? null)
  }

  async function requestQuote() {
    const packageImage = !!(productId || productFile)
    if (packageImage && !packageRights) throw new Error('商品画像の利用権限を確認してください。')
    if (['edit', 'outpaint'].includes(operation) && !background) throw new Error('編集する背景画像を選択してください。')
    const referenceGuide = !!guide && !['edit', 'outpaint'].includes(operation)
    if (referenceGuide && (!configured?.reference || !guideApproved)) throw new Error('参考画像を送信する許諾を確認してください。')
    const source = productFile ? await retainCutout(productFile) : productId || null
    if (productFile && source) {
      setProductId(source)
      setProductFile(null)
    }
    const plan = generationPlan.parse({
      projectId: project.id, sectionId: section.id, provider, operation, size, role,
      project: project.name, subject, revision, creative, package: packageImage,
      sourceAssetId: source, referenceGuide, focal, scale,
    })
    const response = await api(token, 'action=quote', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(plan),
    })
    setQuote(jobSchema.parse(await response.json()))
    setApproved(false)
  }

  async function start() {
    if (!quote || !approved) return
    const form = new FormData()
    if (quote.plan.package) {
      const product = productFile ?? await readImage(productId)
      if (!product) throw new Error('商品画像を読み込めません。')
      form.append('product', product, 'product-cutout.png')
    }
    if (['edit', 'outpaint'].includes(quote.plan.operation) && background) {
      form.append('input', background, 'background.webp')
      if (quote.plan.operation === 'edit') form.append('mask', mask ?? await makeMask(background, box), 'mask.png')
    }
    if (quote.plan.referenceGuide && guide) {
      form.append('guide', guide)
      if (guideApproved) form.set('referenceApproved', 'yes')
    }
    form.set('approve', 'yes')
    form.set('approvedEstimate', String(quote.estimate))
    await api(token, 'action=start&id=' + quote.id, { method: 'POST', body: form })
    const next = { ...quote, status: 'running' as const }
    setJob(next)
    setJobs(list => [next, ...list.filter(item => item.id !== next.id)])
    setQuote(null)
    setApproved(false)
  }

  async function cancel(item: Job) {
    await api(token, 'action=cancel&id=' + item.id, { method: 'POST' })
    if (item === quote) setQuote(null)
    if (item === job) setJob({ ...item, status: 'cancelled' })
    setJobs(list => list.map(entry => entry.id === item.id ? { ...entry, status: 'cancelled' } : entry))
  }

  async function compare() {
    const finished = jobs.filter(item => item.status === 'succeeded').slice(0, 3)
    if (finished.length < 2) return
    setComparisons(await Promise.all(finished.map(async item => ({
      job: item, image: await (await api(token, 'image&id=' + item.id)).blob(),
    }))))
  }

  async function useBackground(item: Job, operation: 'edit' | 'outpaint' = 'edit') {
    if (!capabilities?.providers.some(candidate => candidate.edit)) throw new Error('部分修正に対応するサービスが設定されていません。')
    const response = await api(token, 'background&id=' + item.id)
    setBackground(await response.blob())
    setMask(null)
    setGuide(null)
    setGuideApproved(false)
    setProductId(item.plan.sourceAssetId ?? '')
    setProductFile(null)
    setPackageRights(false)
    setProvider('openai')
    setOperation(operation)
    setSize(item.plan.size)
    setRole(item.plan.role)
    setSubject(item.plan.subject)
    setFocal(item.plan.focal)
    setScale(item.plan.scale)
    setRevision('')
  }

  async function accept() {
    if (!job?.report || !image || !reviewed || !alt.trim() || !license.trim()) return
    await apply(section.id, new File([image], `studio-${job.id}.webp`, { type: 'image/webp' }), {
      jobId: job.id, provider: job.provider, model: job.model, promptVersion: 1, prompt: job.prompt,
      operation: job.plan.operation, size: job.plan.size, role: job.plan.role, estimateMicrousd: job.estimate, actualMicrousd: null,
      sourceAssetIds: job.plan.sourceAssetId ? [job.plan.sourceAssetId] : [], review: job.report, approvedAt: new Date().toISOString(),
    }, alt.trim(), license.trim())
    setFeedback('承認した画像をセクションに適用しました。')
  }

  if (!capabilities?.enabled) return <div className="pipeline">
    <p role="status">{capabilities ? 'クラウド画像生成は未設定です。インスペクターの画像から手動アップロードできます。' : '画像サービスを確認中'}</p>
    {error && <p role="alert">{error}</p>}
  </div>

  return <div className="pipeline">
    <p className="hint">{library[section.type].label} · 画像内の文字は生成せず、見出しと本文はエディターで配置します。</p>
    <label className="field"><span>許可された Supabase セッショントークン</span><input type="password" autoComplete="off"
      value={token} maxLength={8192} disabled={busy || !!quote || job?.status === 'running'} onChange={e => { setToken(e.target.value); setJob(null); setJobs([]); setComparisons([]) }} /></label>
    <button className="button" disabled={!token || busy} onClick={() => void run(history)}>このセクションの画像履歴を読み込む</button>
    {!creative?.approvedAt && <p className="hint">画像の見積もり前に「リサーチと企画」で企画と構成を承認してください。</p>}
    <fieldset disabled={busy || !!quote || job?.status === 'running'}>
      <legend>画像の設定</legend>
      <label className="field"><span>サービス</span><select value={provider} onChange={e => {
        const id = e.target.value as Provider
        setProvider(id)
        if (!capabilities.providers.find(item => item.id === id)?.edit) {
          if (operation === 'edit' || operation === 'outpaint') setOperation('generate')
          setGuide(null); setGuideApproved(false)
        }
      }}>{capabilities.providers.map(item => <option key={item.id} value={item.id}>{item.model}</option>)}</select></label>
      <label className="field"><span>操作</span><select value={operation} onChange={e => setOperation(e.target.value as GenerationPlan['operation'])}>
        <option value="generate">新規生成・再生成</option><option value="variation">バリエーション</option>
        <option value="edit" disabled={!configured?.edit}>部分修正</option>
        <option value="outpaint" disabled={!configured?.outpaint}>背景の外側を生成（アウトペインティング）</option>
      </select></label>
      <label className="field"><span>画像の役割</span><select value={role} onChange={e => setRole(e.target.value as GenerationPlan['role'])}>
        {roles.map(item => <option key={item} value={item}>{rolesLabel[item]}</option>)}
      </select></label>
      <label className="field"><span>画像サイズ</span><select value={size} onChange={e => setSize(e.target.value as GenerationPlan['size'])}>
        {sizes.map(item => <option key={item} value={item}>{item}</option>)}
      </select></label>
      <label className="field"><span>被写体・場面</span><textarea value={subject} maxLength={1000} onChange={e => setSubject(e.target.value)} /></label>
      <label className="field"><span>修正・生成の指示</span><textarea value={revision} maxLength={600} onChange={e => setRevision(e.target.value)} /></label>
      <details className="settings">
        <summary>元の商品パッケージ・ロゴを合成</summary>
        <p className="hint">透過素材を背景の上に重ねます。商品写真とロゴは生成サービスに送信しません。</p>
        {Object.keys(project.assets).length > 0 && <label className="field"><span>プロジェクトの透過画像</span>
          <select value={productId} onChange={e => { setProductFile(null); setProductId(e.target.value); setPackageRights(false) }}>
            <option value="">選択しない</option>{Object.values(project.assets).filter(asset => asset.purpose !== 'reference').map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
          </select></label>}
        <label className="field"><span>透過 PNG・WebP を選ぶ</span><input type="file" accept="image/png,image/webp" onChange={e => { setProductFile(fileChange(e)); setProductId(''); setPackageRights(false) }} /></label>
        <label className="check"><input type="checkbox" checked={packageRights} onChange={e => setPackageRights(e.target.checked)} />商品素材とロゴの利用許諾を確認した</label>
        <label className="field"><span>被写体・商品の配置</span><select value={focal} onChange={e => setFocal(e.target.value as GenerationPlan['focal'])}>
          <option value="left">左</option><option value="center">中央</option><option value="right">右</option>
        </select></label>
        <label className="field"><span>商品サイズ（画面高に対する上限） {scale}%</span><input type="range" min={20} max={80} value={scale} onChange={e => setScale(e.target.valueAsNumber)} /></label>
      </details>
      {configured?.reference && !['edit', 'outpaint'].includes(operation) && <details className="settings">
        <summary>参考画像の光・構図を参照</summary>
        <label className="field"><span>生成サービスに送る参考画像</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { setGuide(fileChange(event)); setGuideApproved(false) }} /></label>
        {guide && <label className="check"><input type="checkbox" checked={guideApproved} onChange={event => setGuideApproved(event.target.checked)} />参考画像を選択した生成サービスへ送る権限がある</label>}
      </details>}
      {operation === 'outpaint' && <label className="field"><span>拡張する元の背景画像</span><input type="file" accept="image/png,image/jpeg,image/webp"
        onChange={event => setBackground(fileChange(event))} /></label>}
      {operation === 'edit' && <div>
        <label className="field"><span>修正する背景画像</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { setBackground(fileChange(e)); setMask(null) }} /></label>
        <label className="field"><span>透過 PNG マスク（任意）</span><input type="file" accept="image/png" onChange={e => setMask(fileChange(e))} /></label>
        {backgroundUrl && <figure className="mask-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={backgroundUrl} alt="部分修正の背景" />
          {!mask && <span aria-hidden="true" style={{ left: box.x + '%', top: box.y + '%', width: box.width + '%', height: box.height + '%' }} />}
        </figure>}
        {!mask && <div className="pipeline-actions">
          {([['x', '左'], ['y', '上'], ['width', '幅'], ['height', '高さ']] as const).map(([key, label]) =>
            <label className="field" key={key}><span>修正範囲の{label}（%）</span><input type="number" min={key === 'width' || key === 'height' ? 1 : 0} max={99} value={box[key]}
              onChange={e => setBox({ ...box, [key]: Math.max(key === 'width' || key === 'height' ? 1 : 0, Math.min(99, Number(e.target.value))) })} /></label>)}
        </div>}
      </div>}
      <button className="button primary" disabled={!configured || !creative?.approvedAt || !token.trim() || !subject.trim()} onClick={() => void run(requestQuote)}>1枚の見積もりを作る</button>
    </fieldset>
    {quote && <section>
      <h3>費用の承認</h3>
      <p>{quote.model} · 1枚 · {quote.plan.size} · 上限見積もり {dollars(quote.estimate)}</p>
      <p className="hint">1回につき1枚。セクションの開始上限は12回で、各案で見積もりと承認が必要です。</p>
      <p className="hint">実料金はプロバイダー側で確認します。キャンセルや失敗時も、送信済みの処理に費用が発生する場合があります。</p>
      <label className="check"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />この見積額での画像生成を承認する</label>
      <div className="pipeline-actions">
        <button className="button primary" disabled={!approved || busy} onClick={() => void run(start)}>承認して生成</button>
        <button className="button" disabled={busy} onClick={() => void run(() => cancel(quote))}>見積もりを取り消す</button>
      </div>
    </section>}
    {!!jobs.length && <section><h3>画像候補とジョブ</h3>
      <button className="button" disabled={busy || !!quote || job?.status === 'running' || jobs.filter(item => item.status === 'succeeded').length < 2}
        onClick={() => void run(compare)}>完成した生成案を並べて比較</button>
      {!!comparisons.length && <div className="creative-options">{comparisons.map((candidate, i) => <div key={candidate.job.id}>
        <ComparedImage image={candidate.image} label={`生成候補 ${i + 1}`} />
        <button className="button" disabled={busy || !!quote || job?.status === 'running'} onClick={() => setJob(candidate.job)}>候補 {i + 1} の詳細</button>
      </div>)}</div>}
      {jobs.map(item => <button className="list-button" type="button" key={item.id} onClick={() => setJob(item)} disabled={busy || !!quote || (job?.status === 'running' && item.id !== job.id)}>
        {statuses[item.status]} · {dollars(item.estimate)} <small>{new Date(item.created_at).toLocaleString('ja-JP')}</small>
      </button>)}
    </section>}
    {job && <section>
      <h3>{statuses[job.status]}</h3>
      {job.status === 'running' && <button className="button" disabled={busy} onClick={() => void run(() => cancel(job))}>生成をキャンセル</button>}
      {job.failure && <p role="status">{job.failure}</p>}
      {job.report && imageUrl && <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="generation-preview" src={imageUrl} alt="生成候補の確認画像" />
        <p className="hint">{job.report.width} × {job.report.height} · {Math.ceil(job.report.bytes / 1024)} KB · 明度 {job.report.brightness} · コントラスト {job.report.contrast}</p>
        {!!job.report.warnings.length && <ul className="pipeline-list">{job.report.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        <div className="pipeline-actions">
          <button className="button" disabled={busy || !capabilities.providers.some(item => item.edit)} onClick={() => void run(() => useBackground(job))}>背景を部分修正</button>
          <button className="button" disabled={busy || !!quote || !capabilities.providers.some(item => item.outpaint)}
            onClick={() => void run(() => useBackground(job, 'outpaint'))}>背景の外側を生成</button>
          <button className="button" disabled={busy || !!quote} onClick={() => void run(async () => {
            const background = await api(token, 'background&id=' + job.id)
            editImage(await background.blob())
          })}>背景を画像編集に取り込む</button>
          <button className="button" disabled={busy || !!quote} onClick={() => {
            setOperation('variation'); setSubject(job.plan.subject); setSize(job.plan.size); setRole(job.plan.role)
            setRevision(job.report?.warnings.join(' ').slice(0, 600) || '同じ照明と配色で別の構図')
          }}>改善・別案の条件にする</button>
        </div>
        <label className="field"><span>生成画像の代替テキスト</span><input value={alt} maxLength={500} onChange={e => setAlt(e.target.value)} /></label>
        <label className="field"><span>素材の利用条件・出典メモ</span><input value={license} maxLength={512} onChange={e => setLicense(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />商品パッケージ・ロゴ・人物・掲載権限を目視確認した</label>
        <button className="button primary" disabled={!reviewed || !alt.trim() || !license.trim() || busy} onClick={() => void run(accept)}>承認してセクションに適用</button>
      </>}
    </section>}
    {error && <p role="alert">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
  </div>
}
