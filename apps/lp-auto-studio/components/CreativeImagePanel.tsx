'use client'

import { useEffect, useState, type PointerEvent } from 'react'
import { z } from 'zod'
import type { Project, Section } from '../lib/contracts'
import { creativeEditSchema, creativeReportSchema, starterEdit, type CreativeEdit } from '../lib/creative-image/schema'
import { saveFile } from '../lib/export'
import { library } from '../lib/library'
import { readCreativeLayers, readImage, saveCreativeLayers } from '../lib/storage'

const responseSchema = z.object({
  image: z.string().min(1).max(20_000_000), cutout: z.string().max(20_000_000).optional(),
  report: creativeReportSchema,
  reference: z.object({ luminosity: z.number(), contrast: z.number(), detailZone: creativeReportSchema.shape.detailZone, brandShare: z.number().nullable() }).optional(),
  vision: z.object({ summary: z.string(), findings: z.array(z.object({ message: z.string() })) }).optional(),
  visionError: z.string().optional(),
})
type Layers = { product: Blob | null; background: Blob | null; reference: Blob | null }
type Candidate = { image: Blob; cutout?: Blob; report: z.infer<typeof creativeReportSchema>; edit: CreativeEdit; layers: Layers }
function decode(value: string, type: string) {
  return new Blob([Uint8Array.from(atob(value), character => character.charCodeAt(0))], { type })
}
function useBlobUrl(blob?: Blob | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const path = blob ? URL.createObjectURL(blob) : ''
    setUrl(path)
    return () => { if (path) URL.revokeObjectURL(path) }
  }, [blob])
  return url
}
function CandidateImage({ image, label }: { image: Blob; label: string }) {
  const url = useBlobUrl(image)
  return url ? <img src={url} alt={label} className="creative-preview" /> : null
}

export function CreativeImagePanel({ project, section, seed, apply, regenerate }: {
  project: Project; section: Section; seed: Blob | null
  apply: (file: File, alt: string, license: string) => Promise<void>
  regenerate: (prompt: string) => void
}) {
  const [product, setProduct] = useState<Blob | null>(null)
  const [background, setBackground] = useState<Blob | null>(seed)
  const [reference, setReference] = useState<Blob | null>(null)
  const [edit, setEdit] = useState<CreativeEdit>({ ...starterEdit, palette: [project.theme.background, project.theme.surface, project.theme.accent] })
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [index, setIndex] = useState(0)
  const [alt, setAlt] = useState('')
  const [license, setLicense] = useState('')
  const [approved, setApproved] = useState(false)
  const [visionAvailable, setVisionAvailable] = useState(false)
  const [allowVision, setAllowVision] = useState(false)
  const [scan, setScan] = useState<z.infer<typeof responseSchema>['reference']>()
  const [vision, setVision] = useState<string[]>([])
  const [hydrated, setHydrated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const productUrl = useBlobUrl(product)
  const selected = candidates[index]
  const detailLabel = { left: '左', center: '中央', right: '右', undetermined: '明確な偏りなし' } as const
  const assets = Object.values(project.assets).filter(asset => asset.purpose !== 'reference')

  useEffect(() => {
    void fetch('/api/creative-image').then(response => response.json()).then(value => setVisionAvailable(value.vision === true)).catch(() => {})
  }, [])
  useEffect(() => {
    let active = true
    void readCreativeLayers(project.id, section.id).then(saved => {
      if (!saved || !active) return
      const parsed = creativeEditSchema.safeParse(saved.edit)
      if (parsed.success) setEdit({ ...parsed.data, palette: [project.theme.background, project.theme.surface, project.theme.accent] })
      setProduct(saved.product)
      setBackground(seed ?? saved.background)
      setReference(saved.reference)
    }).catch(() => { if (active) setError('保存済みのレイヤーを読み込めませんでした。') })
      .finally(() => { if (active) setHydrated(true) })
    return () => { active = false }
  }, [project.id, section.id, seed])

  async function storeLayers(settings = edit, layers: Layers = { product, background, reference }) {
    const decoded = creativeEditSchema.safeParse(settings)
    if (!decoded.success) throw new Error('保存する前に切り抜き範囲を確認してください。')
    await saveCreativeLayers(project.id, section.id, { edit: decoded.data, ...layers })
  }
  function set<K extends keyof CreativeEdit>(key: K, value: CreativeEdit[K]) {
    setEdit(previous => ({ ...previous, [key]: value }))
  }
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    setError('')
    try { await action() } catch (reason) {
      setError(reason instanceof Error ? reason.message : '画像を処理できませんでした。')
    } finally { setBusy(false) }
  }
  async function render() {
    const parsed = creativeEditSchema.safeParse(edit)
    if (!parsed.success) throw new Error('切り抜きの範囲を確認してください。輪郭の指定には3点以上必要です。')
    const form = new FormData()
    form.set('edit', JSON.stringify(parsed.data))
    if (product) form.set('product', product)
    if (background) form.set('background', background)
    if (reference) form.set('reference', reference)
    if (allowVision && visionAvailable) { form.set('vision', 'yes'); setAllowVision(false) }
    const result = await fetch('/api/creative-image', { method: 'POST', body: form })
    const json = await result.json()
    if (!result.ok) throw new Error(json.error)
    const data = responseSchema.parse(json)
    setCandidates(previous => [{
      image: decode(data.image, 'image/webp'), cutout: data.cutout ? decode(data.cutout, 'image/png') : undefined,
      report: data.report, edit: parsed.data, layers: { product, background, reference },
    }, ...previous].slice(0, 3))
    setIndex(0)
    setApproved(false)
    setScan(data.reference)
    setVision(data.vision ? [data.vision.summary, ...data.vision.findings.map(finding => finding.message)] : data.visionError ? [data.visionError] : [])
  }
  function outline(event: PointerEvent<HTMLImageElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (edit.polygon.length >= 32 || !rect.width || !rect.height) return
    set('polygon', [...edit.polygon, {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    }])
  }
  const sliders = [
    ['x', '商品の横位置', 0, 1, .01], ['y', '商品の下端位置', 0, 1, .01],
    ['scale', '商品のサイズ', .1, .88, .01], ['shadow', '接地影', 0, 1, .01],
    ['brightness', '背景の明るさ', .5, 1.5, .01], ['saturation', '背景の彩度', 0, 2, .01], ['warmth', '背景の色温度', -.25, .25, .01],
  ] as const
  return <div className="pipeline creative-workbench">
    <p className="hint">{library[section.type].label}の画像を編集します。商品レイヤーの色は保持し、見出しと説明はHTMLで編集します。</p>
    <fieldset disabled={busy || !hydrated}>
      <legend>素材とレイヤー</legend>
      <div className="creative-fields">
        <label className="field"><span>元の商品写真</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => { setProduct(event.target.files?.[0] ?? null); set('polygon', []) }} /></label>
        <label className="field"><span>差し替える背景・外部生成画像</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => setBackground(event.target.files?.[0] ?? null)} /></label>
        <label className="field"><span>参考画像（分析のみ）</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => setReference(event.target.files?.[0] ?? null)} /></label>
        <label className="field"><span>保存済み素材を背景にする</span><select value="" onChange={event => {
          const id = event.target.value
          if (id) void run(async () => setBackground(await readImage(id) ?? null))
        }}><option value="">選択</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
        <label className="field"><span>保存済み素材を商品にする</span><select value="" onChange={event => {
          const id = event.target.value
          if (id) void run(async () => { setProduct(await readImage(id) ?? null); set('polygon', []) })
        }}><option value="">選択</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label>
      </div>
      <div className="pipeline-actions">
        <label className="check"><input type="checkbox" checked={edit.productVisible} onChange={event => set('productVisible', event.target.checked)} />商品を表示</label>
        <label className="check"><input type="checkbox" checked={edit.backgroundVisible} onChange={event => set('backgroundVisible', event.target.checked)} />背景を表示</label>
      </div>
      <div className="creative-fields">
        <label className="field"><span>キャンバス比率</span><select value={edit.ratio} onChange={event => set('ratio', event.target.value as CreativeEdit['ratio'])}>
          <option value="wide">横長 3:2</option><option value="square">正方形 1:1</option><option value="portrait">縦長 2:3</option>
        </select></label>
        <label className="field"><span>出力サイズ（長辺）</span><select value={edit.resolution} onChange={event => set('resolution', Number(event.target.value) as CreativeEdit['resolution'])}>
          <option value="1024">1024 px</option><option value="1536">1536 px</option><option value="2048">2048 px · 補間拡大</option>
        </select></label>
        <label className="field"><span>背景の収まり</span><select value={edit.backgroundMode} onChange={event => set('backgroundMode', event.target.value as CreativeEdit['backgroundMode'])}>
          <option value="cover">全面を埋める</option><option value="contain">画像全体を残す</option>
        </select></label>
        <label className="field"><span>背景の下地色</span><input type="color" value={edit.fill} onChange={event => set('fill', event.target.value)} /></label>
        {sliders.map(([key, label, min, max, step]) => <label className="field" key={key}><span>{label} · {Math.round(edit[key] * 100)}%</span>
          <input type="range" min={min} max={max} step={step} value={edit[key]} onChange={event => set(key, event.target.valueAsNumber)} /></label>)}
      </div>
      <label className="field"><span>商品写真の切り抜き</span><select value={edit.cutout} onChange={event => set('cutout', event.target.value as CreativeEdit['cutout'])}>
        <option value="keep">元画像・既存の透過を保持</option><option value="edge">均一な背景を縁から除去</option><option value="polygon">輪郭を手動指定</option>
      </select></label>
      {edit.cutout === 'edge' && <label className="field"><span>背景除去の強さ</span><input type="range" min={5} max={140} value={edit.keyTolerance} onChange={event => set('keyTolerance', event.target.valueAsNumber)} /></label>}
      {edit.cutout === 'polygon' && productUrl && <>
        <p className="hint">残す商品の縁に沿って3点以上を順に指定します。</p>
        <div className="creative-outline">
          <img src={productUrl} alt="輪郭を指定する元の商品写真" onPointerDown={outline} />
          {edit.polygon.map((point, i) => <span key={i} style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }} />)}
        </div>
        <button className="button" onClick={() => set('polygon', edit.polygon.slice(0, -1))}>最後の点を削除</button>
      </>}
      <details className="settings"><summary>商品画像のトリミング範囲</summary><div className="creative-fields">
        {(['left', 'top', 'right', 'bottom'] as const).map((side, i) => <label className="field" key={side}><span>{['左端', '上端', '右端', '下端'][i]}（%）</span>
          <input type="number" min={0} max={100} value={Math.round(edit.crop[side] * 100)}
            onChange={event => set('crop', { ...edit.crop, [side]: Math.max(0, Math.min(100, Number(event.target.value))) / 100 })} /></label>)}
      </div></details>
      {visionAvailable && <label className="check"><input type="checkbox" checked={allowVision} onChange={event => setAllowVision(event.target.checked)} />今回の結果をローカル画像認識モデルにも送る</label>}
      <button className="button" disabled={!background && !product} onClick={() => void run(async () => {
        await storeLayers()
        setMessage('このセクションの編集レイヤーをブラウザーに保存しました。')
      })}>編集レイヤーを保存</button>
      <button className="button primary" disabled={!background && !product} onClick={() => void run(render)}>編集結果を作る</button>
    </fieldset>
    {busy && <p role="status">画像を処理中</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!!candidates.length && <section><h3>編集候補を比較</h3><div className="creative-options">
      {candidates.map((candidate, i) => <div key={i}><CandidateImage image={candidate.image} label={`編集候補 ${i + 1}`} />
        <button className="button" aria-pressed={index === i} onClick={() => { setIndex(i); setApproved(false) }}>候補 {i + 1} を選ぶ</button></div>)}
    </div></section>}
    {selected && <section>
      <h3>品質を確認</h3>
      <p>{selected.report.width} × {selected.report.height} px · 明度 {selected.report.luminosity} · 明暗差 {selected.report.contrast} · 暗部 {selected.report.shadowShare}% · 明部 {selected.report.highlightShare}%</p>
      <p>背景の細部が集まる位置（輝度差による推定）: {detailLabel[selected.report.detailZone]}</p>
      {selected.report.brandShare !== null && <p>ブランド色に近い背景画素 {selected.report.brandShare}%</p>}
      {selected.report.productIntegrity !== null && <p>合成前の配置用商品レイヤーと、不透明画素の一致率 {selected.report.productIntegrity}%</p>}
      {scan && <p>参考画像の計測値 · 明度 {scan.luminosity} · 明暗差 {scan.contrast} · 細部の位置 {detailLabel[scan.detailZone]}</p>}
      <ul className="pipeline-list">{[...selected.report.warnings, ...selected.report.review, ...(index === 0 ? vision : [])].map((item, i) => <li key={i}>{item}</li>)}</ul>
      <label className="field"><span>再生成用の修正プロンプト</span><textarea readOnly value={selected.report.revisionPrompt} /></label>
      <div className="pipeline-actions">
        <button className="button" onClick={() => void run(async () => {
          await storeLayers(selected.edit, selected.layers)
          regenerate(selected.report.revisionPrompt)
        })}>クラウドの生成設定に修正案を渡す</button>
        <button className="button" onClick={() => saveFile(selected.image, 'creative-image.webp')}>WebPを保存</button>
        {selected.cutout && <button className="button" onClick={() => saveFile(selected.cutout!, 'product-cutout.png')}>透過商品PNGを保存</button>}
        <button className="button" onClick={() => {
          setEdit(selected.edit)
          setProduct(selected.layers.product)
          setBackground(selected.layers.background)
          setReference(selected.layers.reference)
        }}>この候補の素材と調整値を読み込む</button>
      </div>
      <label className="field"><span>画像の代替テキスト</span><input value={alt} maxLength={500} onChange={event => setAlt(event.target.value)} /></label>
      <label className="field"><span>素材の出典・利用条件</span><input value={license} maxLength={512} onChange={event => setLicense(event.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} />商品・人物・掲載権限を目視確認した</label>
      <button className="button primary" disabled={!approved || !alt.trim() || !license.trim() || busy} onClick={() => void run(async () => {
        await storeLayers(selected.edit, selected.layers)
        await apply(new File([selected.image], 'creative-image.webp', { type: 'image/webp' }), alt.trim(), license.trim())
        setMessage('セクションに画像を適用しました。')
      })}>確認済みの画像を適用</button>
    </section>}
  </div>
}
