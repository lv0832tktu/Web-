'use client'

import { useEffect, useState } from 'react'
import { z } from 'zod'
import type { Project } from '../lib/contracts'
import { applyProposal, designFingerprint, refineDesign } from '../lib/design/apply'
import { proposalResultSchema, roleLabels, sectorIds, sectorLabels, type ProposalResult } from '../lib/design/planner-schema'
import { pageLabels, type SitePage } from '../lib/composition'
import { publishedAssets, publishedPages } from '../lib/delivery/site'
import { readImage } from '../lib/storage'
import { reviewResponseSchema, type ReviewResponse as Reviews, type ReviewResult as Snapshot } from '../lib/design/review-schema'

const scoreLabel = { fit: 'ブランド適合', originality: '独自性', legibility: '視認性', persuasion: '訴求力' } as const
const reviewLabel = { hierarchy: '視線誘導', spacing: '余白', readability: '可読性', crop: '画像配置' } as const
const layoutLabel = { spread: '見開き', column: 'コラム', frame: 'フレーム', inset: '重なり', rail: '整列' } as const

function SnapshotImage({ snapshot, device, title }: { snapshot: Snapshot; device: 'desktop' | 'mobile'; title: string }) {
  return <figure className={`design-shot design-shot--${device}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={snapshot[device]} alt={`${title}の${device === 'desktop' ? 'PC' : 'スマートフォン'}画面`} />
    {snapshot.coverage[device].capturedHeight < snapshot.coverage[device].pageHeight && <figcaption>
      先頭 {snapshot.coverage[device].capturedHeight.toLocaleString('ja-JP')} px を表示
    </figcaption>}
  </figure>
}

export function DesignPanel({ project, update }: {
  project: Project; update: (change: (current: Project) => Project) => void
}) {
  const [sector, setSector] = useState<string>(project.design?.sector ?? '')
  const [result, setResult] = useState<ProposalResult | null>(null)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [vision, setVision] = useState(false)
  const [allowVision, setAllowVision] = useState(false)
  const [review, setReview] = useState<Reviews | null>(null)
  const [before, setBefore] = useState<Snapshot | null>(null)
  const [page, setPage] = useState<SitePage>('index')
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [reviewed, setReviewed] = useState('')
  const [consent, setConsent] = useState(false)
  const [note, setNote] = useState('')
  const plan = result?.proposals.find(item => item.id === selected)
  const pages = publishedPages(project)
  const activeReview = review?.reviews.find(item => item.id === 'current')

  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/design-review', { signal: controller.signal, cache: 'no-store' }).then(response => response.json()).then(data => {
      setEnabled(data.enabled === true)
      setVision(data.vision === true)
    }).catch(() => {})
    return () => controller.abort()
  }, [])

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label)
    setError('')
    setNotice('')
    try { await action() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'デザイン処理に失敗しました。') }
    finally { setBusy('') }
  }

  async function candidates() {
    const response = await fetch('/api/design-proposals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, ...(sector ? { sector } : {}) }),
    })
    if (!response.ok) throw new Error('企画案を作成できませんでした。')
    const data = proposalResultSchema.parse(await response.json())
    setResult(data)
    setSelected(data.recommendedId)
    setReview(null)
    setReviewed('')
  }

  function resetApprovalChecks() {
    setReviewed('')
    setConsent(false)
    setNote('')
  }

  async function capture(all: boolean) {
    const projects = [{ id: 'current', project }]
    if (all && result) projects.push(...result.proposals.slice(0, 3).map(proposal => ({
      id: proposal.id, project: applyProposal(project, proposal, result.sector),
    })))
    const form = new FormData()
    form.set('projects', JSON.stringify(projects))
    form.set('page', page)
    const ids = new Set(projects.flatMap(item => publishedAssets(item.project)))
    let bytes = 0
    for (const id of ids) {
      const asset = await readImage(id)
      if (!asset) throw new Error('掲載画像が見つかりません。素材を確認してください。')
      bytes += asset.size
      if (bytes > 24_000_000) throw new Error('比較に使う画像を合計24 MB以下にしてください。')
      form.set(id, asset, project.assets[id].name)
    }
    if (vision && allowVision && !all) {
      form.set('visionId', 'current')
      form.set('approveVision', 'yes')
      setAllowVision(false)
    }
    const response = await fetch('/api/design-review', { method: 'POST', body: form })
    const json: unknown = await response.json().catch(() => ({}))
    if (!response.ok) {
      const problem = z.object({ error: z.string() }).safeParse(json)
      throw new Error(problem.success ? problem.data.error : 'スクリーンショットを取得できませんでした。')
    }
    const parsed = reviewResponseSchema.parse(json)
    setReview(parsed)
    setReviewed(await designFingerprint(project))
    setConsent(false)
  }

  function adopt() {
    if (!plan || !result) return
    if (activeReview) setBefore(activeReview)
    update(current => applyProposal(current, plan, result.sector))
    setReview(null)
    resetApprovalChecks()
    setNotice('選択した案をページに適用しました。適用後の画面を撮影して確認できます。')
  }

  async function approve() {
    const fingerprint = await designFingerprint(project)
    if (!consent || !note.trim() || !reviewed || fingerprint !== reviewed || !project.design) {
      throw new Error('現在のデザインを撮影し、PC・スマートフォンの両方を確認してください。')
    }
    const prior = project.design.approval
    const approval = {
      fingerprint, approvedAt: new Date().toISOString(), note: note.trim(),
      pages: [...new Set([...(prior?.fingerprint === fingerprint ? prior.pages : []), page])],
    }
    update(current => current.design ? { ...current, design: { ...current.design, approval } } : current)
    setNotice('現在のデザインを人が確認済みとして記録しました。')
  }

  return <div className="design-workbench pipeline">
    <section className="design-intake" aria-label="デザイン方針">
      <label className="field"><span>業種</span><select disabled={!!busy} value={sector} onChange={event => setSector(event.target.value)}>
        <option value="">案件から推定</option>
        {sectorIds.map(id => <option key={id} value={id}>{sectorLabels[id]}</option>)}
      </select></label>
      {pages.length > 1 && <label className="field"><span>比較・評価するページ</span><select disabled={!!busy} value={page} onChange={event => {
        setPage(event.target.value as SitePage)
        setReview(null)
        setBefore(null)
        resetApprovalChecks()
      }}>
        {pages.map(id => <option key={id} value={id}>{pageLabels[id]}</option>)}
      </select></label>}
      <button className="button primary" disabled={!!busy} onClick={() => void run('デザイン案を設計中', candidates)}>3つのデザイン案を作る</button>
    </section>
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}

    {result && <section>
      <div className="design-section-header"><h3>デザイン案を比較</h3><span>{sectorLabels[result.sector]} · 既存レシピ {result.totalRecipes.toLocaleString('ja-JP')} 件</span></div>
      <div className="design-comparison">{result.proposals.map(proposal => {
        const snapshot = review?.reviews.find(item => item.id === proposal.id)
        return <article className="design-option" data-selected={proposal.id === selected} key={proposal.id}>
          <div className="design-colors" aria-label="提案の配色">{(['background', 'surface', 'primary', 'accent'] as const)
            .map(color => <span key={color} style={{ backgroundColor: proposal.palette[color] }} title={proposal.palette[color]} />)}</div>
          <h4>{proposal.name}</h4>
          <p className="design-option-style">{layoutLabel[proposal.layout]} · {proposal.writing === 'vertical' ? '縦組み' : '横組み'}{proposal.id === result.recommendedId && ' · 推奨'}</p>
          {snapshot && <>
            <SnapshotImage snapshot={snapshot} device={device} title={proposal.name} />
            <p className="design-option-style">実測の目安 · {Object.entries(snapshot.scores)
              .map(([key, score]) => `${reviewLabel[key as keyof typeof reviewLabel]} ${score}`).join(' / ')}</p>
          </>}
          <p>{proposal.concept}</p>
          <dl className="design-ratings">{Object.entries(proposal.scores).map(([key, value]) =>
            <div key={key}><dt>{scoreLabel[key as keyof typeof scoreLabel]}</dt><dd>{value}<span> / 100</span></dd></div>)}</dl>
          <ul className="design-rationale">{proposal.rationale.map((reason, i) => <li key={i}>{reason}</li>)}</ul>
          <button className="button" disabled={!!busy} aria-pressed={proposal.id === selected} onClick={() => setSelected(proposal.id)}>この案を選ぶ</button>
        </article>
      })}</div>
      <div className="pipeline-actions">
        <button className="button" disabled={!enabled || !!busy} onClick={() => void run('3案と現在のPC・スマートフォン画面を撮影中', () => capture(true))}>3案を撮影して比較</button>
        <button className="button primary" disabled={!plan || !!busy} onClick={adopt}>選んだ案をページに適用</button>
      </div>
      {plan && <details className="settings">
        <summary>選択案の設計根拠と13担当の確認記録</summary>
        <ul className="design-rationale">{plan.recipes.map(recipe => <li key={recipe.id}>{recipe.id} · {recipe.style} · {recipe.principle}</li>)}</ul>
        <dl className="design-workflow">{plan.roles.map(record => <div key={record.role}>
          <dt>{roleLabels[record.role]} <small>{record.state === 'ready' ? '素材・方針あり' : '要確認'}</small></dt><dd>{record.summary}</dd>
        </div>)}</dl>
      </details>}
    </section>}

    <section className="design-review">
      <div className="design-section-header"><h3>適用中のページを確認</h3>{project.design && <span>{project.design.name}</span>}</div>
      {!enabled && <p className="hint">画面の撮影には撮影ワーカーを使用します。企画案の比較・適用はこの環境でも使えます。</p>}
      {vision && <label className="check"><input type="checkbox" checked={allowVision} disabled={!!busy}
        onChange={event => setAllowVision(event.target.checked)} />今回のPC・スマートフォン画像をローカルの画像認識モデルで評価する</label>}
      <div className="pipeline-actions">
        <button className="button" disabled={!enabled || !!busy} onClick={() => void run('現在のデザインを撮影・評価中', () => capture(false))}>現在のページを撮影して評価</button>
        {review && <div className="design-devices" aria-label="撮影画面の種類">
          <button className="button" aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>PC</button>
          <button className="button" aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>スマートフォン</button>
        </div>}
      </div>
      {activeReview && <div className="design-reviewed">
        {before && <SnapshotImage snapshot={before} device={device} title="改善前" />}
        <SnapshotImage snapshot={activeReview} device={device} title={before ? '改善後' : '現在'} />
        <dl className="design-ratings">{Object.entries(activeReview.scores).map(([key, value]) =>
          <div key={key}><dt>{reviewLabel[key as keyof typeof reviewLabel]}</dt><dd>{value}<span> / 100</span></dd></div>)}</dl>
      </div>}
      {!!activeReview?.findings.length && <ul className="design-findings">
        {activeReview.findings.map((finding, i) => <li key={i}>{finding.message} {finding.viewport && <small>{finding.viewport}</small>}</li>)}
      </ul>}
      {!!activeReview?.suggestions.length && <button className="button" disabled={!!busy} onClick={() => {
        setBefore(activeReview)
        update(current => refineDesign(current, activeReview.suggestions))
        setReview(null)
        resetApprovalChecks()
        setNotice('修正案を適用しました。再撮影で変更前後を比較できます。')
      }}>修正案を適用</button>}
      {review?.vision && <div className="design-vision"><h4>画像認識による確認事項</h4><p>{review.vision.summary}</p>
        <ul className="design-findings">{review.vision.findings.map((finding, i) => <li key={i}>{finding.message}</li>)}</ul>
      </div>}
      {review?.visionError && <p className="hint">{review.visionError}</p>}
    </section>

    {project.design && <fieldset disabled={!!busy}>
      <legend>人によるデザイン承認</legend>
      {project.design.approval && <p role="status">承認済み · {project.design.approval.pages.map(id => pageLabels[id]).join('、')} · {project.design.approval.note}</p>}
      <label className="check"><input type="checkbox" checked={consent} disabled={!reviewed} onChange={event => setConsent(event.target.checked)} />
        PC・スマートフォンの両方で、ブランド適合・視認性・素材の扱いを確認した（撮影範囲外も対象）
      </label>
      <label className="field"><span>承認メモ</span><textarea rows={2} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
      <button className="button primary" disabled={!consent || !note.trim() || !reviewed} onClick={() => void run('確認記録を保存中', approve)}>確認したデザインを承認</button>
    </fieldset>}
  </div>
}
