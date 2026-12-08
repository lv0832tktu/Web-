'use client'

import { useEffect, useState } from 'react'
import type { Project } from '../lib/contracts'
import { publishedAssets } from '../lib/delivery/site'
import { inspectContent, repairProject, type QualityReport } from '../lib/delivery/quality'
import { saveFile } from '../lib/export'
import { readImage } from '../lib/storage'

export function DeliveryPanel({ project, update, locate }: {
  project: Project
  update: (change: (current: Project) => Project) => void
  locate: (id: string) => void
}) {
  const [canonical, setCanonical] = useState('')
  const [external, setExternal] = useState(false)
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [report, setReport] = useState<QualityReport | null>(null)
  const quick = inspectContent(project)

  useEffect(() => {
    let active = true
    fetch('/api/delivery', { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (active) setEnabled(data.enabled === true)
    }).catch(() => { if (active) setEnabled(false) })
    return () => { active = false }
  }, [])

  async function execute(action: 'qa' | 'zip') {
    setError('')
    setFeedback('')
    setBusy(action === 'qa' ? 'Playwright で検査中' : '画像を撮影して ZIP を作成中')
    try {
      const form = new FormData()
      form.set('project', JSON.stringify(project))
      form.set('canonical', canonical.trim())
      form.set('external', external ? 'yes' : 'no')
      let total = 0
      for (const id of publishedAssets(project)) {
        const image = await readImage(id)
        if (!image) throw new Error(`画像「${project.assets[id].name}」を読み込めません。再アップロードしてください。`)
        total += image.size
        if (total > 28_000_000) throw new Error('書き出し対象の画像は合計28 MB以内にしてください。')
        form.set(id, image, project.assets[id].name)
      }
      const response = await fetch('/api/delivery?action=' + action, { method: 'POST', body: form })
      if (!response.ok) {
        const result = await response.json().catch(() => ({}))
        throw new Error(result.error ?? '品質検査・画像出力を完了できませんでした。')
      }
      if (action === 'zip') {
        saveFile(await response.blob(), 'lp-auto-studio-delivery.zip')
        setFeedback('サイト、PNG／WebP、品質レポート付き ZIP を書き出しました。')
      } else {
        setReport(await response.json())
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '品質検査・画像出力に失敗しました。')
    } finally { setBusy('') }
  }

  function fix() {
    const repaired = repairProject(project)
    if (!repaired.fixes.length) {
      setFeedback('自動修正の対象はありません。')
      return
    }
    update(() => repaired.project)
    setReport(null)
    setFeedback(repaired.fixes.join('。') + '。')
  }

  const findings = report?.findings ?? quick
  const errors = findings.filter(finding => finding.severity === 'error').length
  return <div className="pipeline">
    <fieldset disabled={!!busy}>
      <legend>検査と納品</legend>
      <label className="field"><span>公開先のサイトURL（任意）</span><input type="url" maxLength={1500}
        value={canonical} placeholder="https://example.com/brand/" onChange={event => { setCanonical(event.target.value); setReport(null) }} /></label>
      <label className="check"><input type="checkbox" checked={external} onChange={event => { setExternal(event.target.checked); setReport(null) }} />外部リンクの到達も確認する（最大12件）</label>
      <div className="pipeline-actions">
        <button className="button" onClick={fix}>安全に直せる項目を修正</button>
        <button className="button" disabled={!enabled} onClick={() => void execute('qa')}>Playwright で検査</button>
        <button className="button primary" disabled={!enabled} onClick={() => void execute('zip')}>画像とサイトを ZIP で納品</button>
      </div>
      {enabled === false && <p className="hint">撮影ワーカーは未設定です。上部の「書き出し」で基本 ZIP を保存できます。</p>}
    </fieldset>
    {busy && <p role="status">{busy}</p>}
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
    <section>
      <h3>{report ? 'Playwright と商品情報の検査結果' : '商品情報と原稿の事前チェック'}</h3>
      <p>{errors} 件のエラー · {findings.length - errors} 件の確認事項</p>
      {findings.length > 0 && <ul className="delivery-findings">
        {findings.map((finding, index) => <li key={index}>
          <strong>{finding.severity === 'error' ? '要修正' : '要確認'}</strong>
          {' '}{finding.message}
          {(finding.page || finding.viewport) && <small> {finding.page} {finding.viewport && `${finding.viewport}px`}</small>}
          {finding.sectionId && <button className="button" onClick={() => locate(finding.sectionId!)}>該当箇所を開く</button>}
        </li>)}
      </ul>}
    </section>
    {!!report?.measurements.length && <section>
      <h3>ブラウザーの実測値</h3>
      <div className="delivery-metrics">
        <table><thead><tr><th scope="col">ページ</th><th scope="col">幅</th><th scope="col">読込</th><th scope="col">LCP</th><th scope="col">CLS</th><th scope="col">転送</th></tr></thead>
          <tbody>{report.measurements.map(item => <tr key={item.page + item.viewport}>
            <th scope="row">{item.page}</th><td>{item.viewport}px</td><td>{item.loadMs} ms</td>
            <td>{item.lcpMs === null ? '未計測' : `${item.lcpMs} ms`}</td>
            <td>{item.cls}</td><td>{Math.ceil(item.transferredBytes / 1024)} KB</td>
          </tr>)}</tbody></table>
      </div>
    </section>}
  </div>
}
