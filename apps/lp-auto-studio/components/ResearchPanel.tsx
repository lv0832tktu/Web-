'use client'

import { useState } from 'react'
import { z } from 'zod'
import { designAspectLabels, type DesignObservation } from '../lib/design/observation-schema'
import { sectionTypes, type Asset, type Project } from '../lib/contracts'
import { library } from '../lib/library'
import { buildComposition, imageTasks } from '../lib/composition'
import { parseProjectBrief } from '../lib/research/brief'
import { propose } from '../lib/research/creative'
import { creativeSchema, emptyResearch, factSchema, referenceSchema, publicUrl, researchRequest, type Fact, type Research } from '../lib/research/schema'

const responseSchema = z.object({
  candidates: z.array(publicUrl), facts: z.array(factSchema), references: z.array(referenceSchema), errors: z.array(z.string()),
})
const labels: Record<Fact['field'], string> = { name: '商品名', description: '説明', price: '価格', features: '素材・特長', claim: '訴求・根拠要確認', image: '画像候補', ingredients: '原材料・成分', usage: '使い方', faq: 'FAQ', brand: 'ブランド説明', purchase: '購入先 URL' }
const stateLabel = { 'needs-confirmation': '要確認', verified: '確認済み', 'user-provided': '手入力' }
const directionLabel = { editorial: 'エディトリアル', botanical: 'ボタニカル', precision: '機能・精密', commerce: 'コマース' }

function Observations({ rows }: { rows: DesignObservation[] }) {
  const labels = { observed: '観測', inferred: '推定', unverified: '未確認' } as const
  return <dl className="design-workflow">{rows.map(row => <div key={row.aspect}>
    <dt>{designAspectLabels[row.aspect]} <small>{labels[row.status]}</small></dt><dd>{row.detail}</dd>
  </div>)}</dl>
}

export function ResearchPanel({ project, update, addAsset, generate }: {
  project: Project
  update: (change: (current: Project) => Project) => void
  addAsset: (file: File, purpose: Asset['purpose'], license: string) => Promise<NonNullable<Research['referenceImages']>[number]>
  generate: (id: string) => void
}) {
  const [research, setResearch] = useState<Research>(project.research ?? emptyResearch)
  const [candidates, setCandidates] = useState<string[]>([])
  const [messages, setMessages] = useState<string[]>([])
  const [splitPages, setSplitPages] = useState(project.splitBrandPages ?? project.type === 'brand')
  const [assetPurpose, setAssetPurpose] = useState<Asset['purpose']>('reference')
  const [assetLicense, setAssetLicense] = useState('')
  const [busy, setBusy] = useState(false)
  const [manualField, setManualField] = useState<Fact['field']>('description')
  const [manualValue, setManualValue] = useState('')
  const [manualSource, setManualSource] = useState('')
  const creative = research.creative

  async function attach(file: File) {
    setBusy(true)
    setMessages([])
    try {
      const image = await addAsset(file, assetPurpose, assetLicense.trim())
      if (assetPurpose === 'reference') {
        save({ ...research, referenceImages: [...(research.referenceImages ?? []), image].slice(-6),
          creative: creative ? { ...creative, approvedAt: null } : null })
      }
    } catch (error) {
      setMessages([error instanceof Error ? error.message : '画像を取り込めませんでした。'])
    } finally { setBusy(false) }
  }
  const confirmed = research.facts.filter(fact => fact.status !== 'needs-confirmation')
  const confirmedName = confirmed.find(fact => fact.field === 'name')
  const confirmedDescription = confirmed.find(fact => fact.field === 'description' &&
    !research.facts.some(claim => claim.field === 'claim' && claim.value === fact.value && claim.status === 'needs-confirmation'))

  function save(next: Research) {
    setResearch(next)
    update(current => ({ ...current, research: next }))
  }

  function editInput<K extends 'productName' | 'productUrl' | 'referenceInput' | 'notes'>(key: K, value: Research[K]) {
    save({ ...research, [key]: value, creative: creative ? { ...creative, approvedAt: null } : null })
  }

  function extractBrief() {
    const extracted = parseProjectBrief(research.notes)
    const additions = extracted.facts.filter(fact => !research.facts.some(old => old.field === fact.field && old.value === fact.value))
    const referenceInput = [...new Set([...research.referenceInput.split('\n').map(url => url.trim()).filter(Boolean), ...extracted.references])].slice(0, 3).join('\n')
    save({
      ...research, referenceInput, productUrl: research.productUrl || extracted.productUrl,
      productName: research.productName || extracted.facts.find(fact => fact.field === 'name')?.value.slice(0, 120) || '',
      facts: [...research.facts, ...additions].slice(0, 40),
      creative: creative ? { ...creative, approvedAt: null } : null,
    })
    setMessages([additions.length
      ? `案件文から ${Math.min(40 - research.facts.length, additions.length)} 件を商品情報の候補に追加しました。`
      : '追加できる項目がありません。「商品説明：」「原材料：」「使い方：」などのラベルを付けるか手入力してください。'])
  }

  async function collect(discoveryUrl?: string) {
    const request = researchRequest.safeParse({
      productName: research.productName, productUrl: research.productUrl.trim(),
      references: research.referenceInput.split('\n').map(v => v.trim()).filter(Boolean), discoveryUrl,
    })
    if (!request.success) { setMessages(['商品 URL と最大3件の参考 URL を確認してください。']); return }
    setBusy(true)
    setMessages([])
    try {
      const response = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.data) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      const result = responseSchema.parse(data)
      setCandidates(result.candidates)
      setMessages(result.errors)
      const prior = research.facts.filter(fact => fact.status !== 'needs-confirmation')
      const facts = [...prior, ...result.facts.filter(fact => !prior.some(old => old.field === fact.field && old.value === fact.value && old.source === fact.source))].slice(0, 40)
      save({ ...research, productUrl: discoveryUrl ?? research.productUrl, facts, references: result.references,
        creative: creative ? { ...creative, approvedAt: null } : null })
    } catch { setMessages(['調査結果を取得できませんでした。URL を確認するか手入力で続けてください。']) }
    finally { setBusy(false) }
  }

  function addManual() {
    const fact = factSchema.safeParse({ field: manualField, value: manualValue, source: manualSource.trim() || null,
      confidence: 1, status: 'user-provided', retrievedAt: new Date().toISOString() })
    if (!fact.success) { setMessages(['手入力の内容と出典 URL を確認してください。']); return }
    save({ ...research, facts: [...research.facts, fact.data], creative: creative ? { ...creative, approvedAt: null } : null })
    setManualValue('')
    setManualSource('')
    setMessages([])
  }

  return <div className="pipeline">
    <fieldset disabled={busy}>
      <legend>商品と参考ページ</legend>
      <label className="field"><span>商品名</span><input value={research.productName} maxLength={120} onChange={e => editInput('productName', e.target.value)} /></label>
      <label className="field"><span>商品 URL</span><input type="url" value={research.productUrl} maxLength={2048} onChange={e => editInput('productUrl', e.target.value)} /></label>
      <label className="field"><span>参考 LP の URL（1行に1件、最大3件）</span><textarea value={research.referenceInput} maxLength={6500} onChange={e => editInput('referenceInput', e.target.value)} /></label>
      <label className="field"><span>対象の読者・ブランドの指示（案件文）</span><textarea value={research.notes} maxLength={2000} onChange={e => editInput('notes', e.target.value)} /></label>
      <div className="pipeline-actions"><button className="button" disabled={!research.notes.trim()} onClick={extractBrief}>案件文から項目を抽出</button>
      <button className="button primary" onClick={() => void collect()}>{busy ? '調査中' : '公開情報を収集'}</button></div>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>参考画像と使用素材</legend>
      <label className="field"><span>制作素材の用途</span><select value={assetPurpose} onChange={e => setAssetPurpose(e.target.value as Asset['purpose'])}>
        <option value="reference">参考画像（分析専用）</option><option value="product">商品写真（ヒーロー用）</option>
        {sectionTypes.filter(type => library[type].image).map(type => <option key={type} value={type}>{library[type].label}に使用</option>)}
      </select></label>
      <label className="field"><span>制作素材の出典・利用許諾</span><input maxLength={512} value={assetLicense} onChange={e => setAssetLicense(e.target.value)} /></label>
      <label className="field"><span>制作素材をアップロード</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif"
        disabled={!assetLicense.trim() || (assetPurpose === 'reference' && (research.referenceImages?.length ?? 0) >= 6)}
        onChange={e => { const file = e.target.files?.[0]; if (file) void attach(file); e.target.value = '' }} /></label>
      {(research.referenceImages ?? []).map(image => <details className="settings" key={image.id}>
        <summary>参考画像 · {image.width} × {image.height} · 平均明度 {image.brightness}</summary>
        {image.design?.length ? <Observations rows={image.design} /> : <p className="hint">詳細な観測結果を追加するには画像を再取り込みしてください。</p>}
      </details>)}
      {Object.values(project.assets).filter(asset => asset.purpose && asset.purpose !== 'reference')
        .map(asset => <p className="hint" key={asset.id}>{asset.name} · {asset.purpose === 'product' ? '商品写真' : library[asset.purpose as keyof typeof library].label}</p>)}
    </fieldset>
    {messages.length > 0 && <ul role="status" className="pipeline-list">{messages.map(message => <li key={message}>{message}</li>)}</ul>}
    {candidates.length > 0 && <section><h3>商品ページ候補</h3>
      {candidates.map(url => <button className="list-button" key={url} disabled={busy} onClick={() => void collect(url)}>{url}</button>)}
    </section>}
    <section>
      <h3>商品情報・出典</h3>
      <ul className="pipeline-list">{research.facts.map((fact, i) => <li key={i}>
        <strong>{labels[fact.field]}</strong> · {stateLabel[fact.status]} · {Math.round(fact.confidence * 100)}%
        <p>{fact.value}</p>
        <small>{new Date(fact.retrievedAt).toLocaleString('ja-JP')} {fact.source && <a href={fact.source} target="_blank" rel="noreferrer">出典</a>}</small>
        <div className="pipeline-actions">
          {fact.status !== 'user-provided' && <button className="button" disabled={busy} onClick={() => save({
            ...research, creative: creative ? { ...creative, approvedAt: null } : null,
            facts: research.facts.map((old, index) => index === i ? { ...old, status: old.status === 'verified' ? 'needs-confirmation' : 'verified' } : old),
          })}>{fact.status === 'verified' ? '確認を取り消す' : fact.source ? '出典を確認した' : '案件文を確認した'}</button>}
          <button className="button" disabled={busy} onClick={() => save({ ...research, facts: research.facts.filter((_, index) => i !== index), creative: creative ? { ...creative, approvedAt: null } : null })}>取り除く</button>
        </div>
      </li>)}</ul>
      {!research.facts.length && <p className="hint">未収集・不明な項目は手入力で補えます。</p>}
      {(confirmedName || confirmedDescription) && <button className="button" disabled={busy} onClick={() => update(current => {
        const hero = current.order.find(id => current.sections[id].type === 'Hero')
        if (!hero) return current
        const section = current.sections[hero]
        return { ...current, sections: { ...current.sections, [hero]: {
          ...section,
          heading: confirmedName?.value.slice(0, 240) ?? section.heading,
          body: confirmedDescription?.value ?? section.body,
          sources: [...new Set([...section.sources, ...[confirmedName, confirmedDescription].flatMap(fact =>
            fact?.source?.startsWith('https://') ? [fact.source] : [])])].slice(0, 10),
        } } }
      })}>確認済みの商品名・説明をヒーローに反映</button>}
      <details className="settings"><summary>商品情報を手入力</summary>
        <label className="field"><span>項目</span><select value={manualField} onChange={e => setManualField(e.target.value as Fact['field'])}>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="field"><span>内容</span><textarea maxLength={1200} value={manualValue} onChange={e => setManualValue(e.target.value)} /></label>
        <label className="field"><span>出典 URL（任意）</span><input type="url" maxLength={2048} value={manualSource} onChange={e => setManualSource(e.target.value)} /></label>
        <button className="button" disabled={busy || !manualValue.trim() || research.facts.length >= 40} onClick={addManual}>情報を追加</button>
      </details>
    </section>
    {research.references.length > 0 && <section><h3>参考 LP の構造分析</h3>
      {research.references.map(reference => <details key={reference.url} className="settings">
        <summary>{new URL(reference.url).hostname}</summary>
        <dl className="pipeline-data">
          <dt>構成</dt><dd>{reference.blocks.join(' → ') || '判定なし'}</dd>
          <dt>配色</dt><dd>{reference.palette.join(' / ') || '判定なし'}</dd>
          <dt>文字組み</dt><dd>{reference.typography.join(' / ') || '判定なし'}</dd>
          <dt>余白</dt><dd>{reference.spacing.join(' / ') || '判定なし'}</dd>
          <dt>素材</dt><dd>画像 {reference.media.images} 件（横 {reference.media.landscape}／縦 {reference.media.portrait}／正方形 {reference.media.square}） · 動画 {reference.media.videos} 件</dd>
          <dt>ボタン候補</dt><dd>{reference.ctas} 件</dd>
        </dl>
        {reference.design?.length ? <Observations rows={reference.design} /> : null}
      </details>)}
    </section>}
    <section>
      <h3>アートディレクションと構成</h3>
      {project.type === 'brand' && <label className="check"><input type="checkbox" checked={splitPages} onChange={e => setSplitPages(e.target.checked)} />商品情報とブランドストーリーを別ページにする</label>}
      <button className="button" disabled={busy || (!research.productName.trim() && !research.facts.some(fact => fact.field === 'name'))}
        onClick={() => save({ ...research, creative: propose(research, project.type) })}>{creative ? '企画案を作り直す' : '企画案を作る'}</button>
      {creative && <div className="creative-fields">
        <p className="hint">{directionLabel[creative.direction]} · {creative.approvedAt ? '承認済み' : '承認待ち'}</p>
        {([['audience', '読者'], ['positioning', '位置づけ'], ['tone', 'トーン'], ['artDirection', '構図・アートディレクション'],
          ['photography', '撮影・照明'], ['rhythm', 'レイアウトの流れ'], ['motion', '動き']] as const).map(([key, label]) =>
          <label key={key} className="field"><span>{label}</span><textarea value={creative[key]} maxLength={key === 'motion' ? 300 : key === 'artDirection' || key === 'photography' ? 1000 : 500}
            onChange={e => save({ ...research, creative: { ...creative, [key]: e.target.value, approvedAt: null } })} /></label>)}
        <div className="pipeline-actions">{creative.palette.map((value, i) => <label className="field" key={i}><span>{['背景', 'サーフェス', 'アクセント'][i]}</span>
          <input type="color" value={value} onChange={e => save({ ...research, creative: { ...creative, palette: creative.palette.map((color, slot) => slot === i ? e.target.value : color), approvedAt: null } })} /></label>)}</div>
        <label className="field"><span>見出しの書体</span><select value={creative.typography} onChange={e => save({ ...research, creative: { ...creative, typography: e.target.value as typeof creative.typography, approvedAt: null } })}><option value="serif">明朝</option><option value="sans">ゴシック</option></select></label>
        {creative.outline.map((type, i) => <div className="pipeline-actions" key={i}>
          <label className="field"><span>構成 {i + 1}</span><select value={type} onChange={e => save({ ...research, creative: { ...creative, outline: creative.outline.map((item, index) => index === i ? e.target.value : item), approvedAt: null } })}>
            {sectionTypes.map(section => <option key={section} value={section}>{library[section].label}</option>)}
          </select></label>
          <button className="button" onClick={() => save({ ...research, creative: { ...creative, outline: creative.outline.filter((_, index) => i !== index), approvedAt: null } })}>取り除く</button>
        </div>)}
        <div className="pipeline-actions">
          <button className="button" disabled={creative.outline.length >= 20} onClick={() => save({ ...research, creative: { ...creative, outline: [...creative.outline, 'EditorialImageText'], approvedAt: null } })}>構成を追加</button>
          <button className="button primary" disabled={busy || !creative.artDirection.trim() || !creative.outline.length} onClick={() => {
            const approved = creativeSchema.parse({ ...creative, approvedAt: new Date().toISOString() })
            save({ ...research, creative: approved })
          }}>企画と構成を承認</button>
          {creative.approvedAt && <button className="button" onClick={() => update(current => buildComposition(current, creative, splitPages))}>ページ構成に反映</button>}
        </div>
      </div>}
    </section>
    {creative?.approvedAt && imageTasks(project).length > 0 && <section>
      <h3>未配置のセクション画像</h3>
      <div className="pipeline-actions">{imageTasks(project).map(section =>
        <button className="button" key={section.id} onClick={() => generate(section.id)}>{library[section.type].label}の画像を準備</button>)}</div>
    </section>}
  </div>
}
