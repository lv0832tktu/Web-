'use client'

import { Copy, Eye, EyeOff, MoveDown, MoveUp, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Project, Section } from '../lib/contracts'
import { library, needsVerification } from '../lib/library'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

function TextField({ label, value, commit, max, multiline = false }: {
  label: string; value: string; commit: (value: string) => void; max: number; multiline?: boolean
}) {
  const [draft, setDraft] = useState(value)
  const common = {
    value: draft, maxLength: max,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value),
    onBlur: () => { if (draft !== value) commit(draft) },
  }
  return <Field label={label}>{multiline ? <textarea rows={3} {...common} /> : <input {...common} />}</Field>
}

export function Inspector({ section, project, update, updateProject, upload, action, generate, regenerate, editImage }: {
  section: Section | undefined; project: Project; update: (changes: Partial<Section>) => void
  updateProject: (update: (project: Project) => Project) => void
  upload: (id: string, file: File, license: string) => Promise<void>
  editImage: () => void
  generate: () => void
  regenerate: () => void
  action: (action: 'up' | 'down' | 'duplicate' | 'hide' | 'delete') => void
}) {
  const [tab, setTab] = useState<'content' | 'style'>('content')
  const [license, setLicense] = useState('')
  const [uploading, setUploading] = useState(false)
  const index = section ? project.order.indexOf(section.id) : -1
  const asset = section?.assetId ? project.assets[section.assetId] : undefined
  const text = (label: string, field: 'heading' | 'eyebrow' | 'body' | 'cta' | 'href' | 'alt' | 'video', max: number, multiline = false) =>
    section && <TextField key={field + section.id + section[field]} label={label} value={section[field]} max={max}
      multiline={multiline} commit={value => update({ [field]: value })} />
  const navigation = section?.type === 'Header' || section?.type === 'Footer'

  return <aside className="inspector panel" aria-label="編集パネル">
    <div className="panel-heading"><SlidersHorizontal size={17} /><h2>インスペクター</h2></div>
    <div className="tabs" aria-label="編集項目">
      <button aria-pressed={tab === 'content'} onClick={() => setTab('content')}>コンテンツ</button>
      <button aria-pressed={tab === 'style'} onClick={() => setTab('style')}>スタイル</button>
    </div>
    <div className="inspector-scroll">
      {tab === 'content' && (section ? <>
        <div className="inspector-title"><h3>{library[section.type].label}</h3>
          <div className="section-actions">
            <button className="icon" aria-label="上へ移動" disabled={index <= 0} onClick={() => action('up')}><MoveUp size={16} /></button>
            <button className="icon" aria-label="下へ移動" disabled={index >= project.order.length - 1} onClick={() => action('down')}><MoveDown size={16} /></button>
            <button className="icon" aria-label="複製" disabled={project.order.length >= 100} onClick={() => action('duplicate')}><Copy size={16} /></button>
            <button className="icon" aria-label={section.hidden ? '表示する' : '非表示にする'} onClick={() => action('hide')}>
              {section.hidden ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button className="icon danger" aria-label="削除" onClick={() => action('delete')}><Trash2 size={16} /></button>
          </div>
        </div>
        {text(navigation ? '表示名' : '見出し', 'heading', 240, !navigation)}
        {!navigation && text('ラベル', 'eyebrow', 100)}
        {!navigation && text('本文', 'body', 4000, true)}
        {!navigation && <button className="button" disabled={!project.research?.creative?.approvedAt} onClick={regenerate}>このセクションの原稿を再構成</button>}
        {library[section.type].image && <details open={!!asset} className="settings">
          <summary>画像</summary>
          <button className="button" onClick={editImage}>画像編集・合成</button>
          <button className="button" onClick={generate}>このセクションの画像を生成</button>
          {asset && <>
            <p className="asset-name">{asset.name} · {asset.width} × {asset.height}</p>
            {text('代替テキスト', 'alt', 500)}
            <Field label="トリミング">
              <select value={section.fit} onChange={event => update({ fit: event.target.value as Section['fit'] })}>
                <option value="cover">枠を埋める</option><option value="contain">全体を表示</option>
              </select>
            </Field>
            <Field label={`焦点 X · ${section.focalX}%`}><input type="range" value={section.focalX} onChange={event => update({ focalX: event.target.valueAsNumber })} /></Field>
            <Field label={`焦点 Y · ${section.focalY}%`}><input type="range" value={section.focalY} onChange={event => update({ focalY: event.target.valueAsNumber })} /></Field>
            <button className="button" onClick={() => update({ assetId: null, alt: '' })}>画像を取り外す</button>
          </>}
          {Object.keys(project.assets).length > 0 && <Field label="既存画像を使う">
            <select value={section.assetId ?? ''} onChange={event => update({ assetId: event.target.value || null, alt: '' })}>
              <option value="">画像なし</option>
              {Object.values(project.assets).filter(item => item.purpose !== 'reference').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>}
          <Field label="利用許諾・出典メモ"><input placeholder="例　自社撮影、利用許諾済み" maxLength={512} value={license} onChange={event => setLicense(event.target.value)} /></Field>
          <Field label={asset ? '画像を差し替える' : '画像をアップロード'}>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif"
              disabled={!license.trim() || uploading}
              onChange={async event => {
                const input = event.currentTarget
                const file = input.files?.[0]
                if (!file) return
                setUploading(true)
                try { await upload(section.id, file, license.trim()) } finally {
                  input.value = ''
                  setUploading(false)
                }
              }} />
          </Field>
        </details>}
        {section.type === 'Video' && text('動画の HTTPS URL', 'video', 2048)}
        <details className="settings">
          <summary>{navigation ? 'ナビゲーション' : 'アクションボタン'}</summary>
          {text('リンクのラベル', 'cta', 100)}
          {text('リンク先（URL または #アンカー）', 'href', 2048)}
          <label className="field"><span>このセクションへのアンカー</span><input readOnly value={`#${section.id}`} onFocus={event => event.currentTarget.select()} /></label>
        </details>
        {library[section.type].items && <details className="settings" open={section.items.length > 0}>
          <summary>項目</summary>
          {section.items.map((item, i) => <div className="item-fields" key={i}>
            <TextField key={'title' + i + item.title} label={`項目 ${i + 1} のタイトル`} value={item.title} max={240}
              commit={title => update({ items: section.items.map((entry, index) => index === i ? { ...entry, title } : entry) })} />
            <TextField key={'text' + i + item.text} label={navigation ? 'リンク先' : '説明'} value={item.text} max={2000} multiline={!navigation}
              commit={text => update({ items: section.items.map((entry, index) => index === i ? { ...entry, text } : entry) })} />
            <button className="button" onClick={() => update({ items: section.items.filter((_, index) => index !== i) })}>項目を削除</button>
          </div>)}
          <button className="button" disabled={section.items.length >= 20} onClick={() => update({ items: [...section.items, { title: '', text: '' }] })}>項目を追加</button>
        </details>}
        <details className="settings" open={needsVerification(section.type)}>
          <summary>出典と確認</summary>
          <TextField key={section.id + section.sources.join()} label="出典 URL（HTTPS、1行に1件）" value={section.sources.join('\n')} multiline max={20480}
            commit={value => update({ sources: value.split('\n').map(line => line.trim()).filter(Boolean), verified: false })} />
          {needsVerification(section.type) && <label className="check">
            <input type="checkbox" checked={section.verified} disabled={!section.sources.length}
              onChange={event => update({ verified: event.target.checked })} />出典と掲載許可を確認した
          </label>}
          {needsVerification(section.type) && !section.verified && <p className="hint">出典と掲載許可の確認後にページに表示されます。</p>}
        </details>
      </> : <p className="hint">編集するセクションを追加してください。</p>)}
      {tab === 'style' && <>
        {section && <div className="style-section">
          <h3>セクション</h3>
          <Field label="レイアウト"><select value={section.variant} onChange={event => update({ variant: event.target.value as Section['variant'] })}>
            <option value="center">中央</option><option value="split">テキスト左・画像右</option><option value="reverse">画像左・テキスト右</option><option value="feature">ワイド写真</option>
          </select></Field>
          {project.design && !navigation && <div className="style-section">
            <Field label="デザインレイアウト"><select value={section.art?.layout ?? ''} onChange={event => {
              const layout = event.target.value as NonNullable<Section['art']>['layout'] | ''
              update({ art: layout ? { ...section.art, layout, align: section.art?.align ?? 'right', writing: section.art?.writing ?? 'horizontal',
                imageTreatment: section.art?.imageTreatment ?? 'inset' } : undefined })
            }}>
              <option value="">標準レイアウト</option><option value="spread">非対称の見開き</option>
              <option value="column">コラム</option><option value="frame">大判の写真面</option><option value="inset">写真との重なり</option>
              <option value="rail">情報の整列</option>
            </select></Field>
            {section.art && <>
              <Field label="見出しの組み方向"><select value={section.art.writing} onChange={event => section.art && update({ art: {
                ...section.art, writing: event.target.value as NonNullable<Section['art']>['writing'],
              } })}><option value="horizontal">横組み</option><option value="vertical">縦組み（短い見出し）</option></select></Field>
              <Field label="写真の配置"><select value={section.art.align} onChange={event => section.art && update({ art: {
                ...section.art, align: event.target.value as NonNullable<Section['art']>['align'],
              } })}><option value="left">左</option><option value="right">右</option><option value="full">全面</option></select></Field>
              <Field label="写真の見せ方"><select value={section.art.imageTreatment} onChange={event => section.art && update({ art: {
                ...section.art, imageTreatment: event.target.value as NonNullable<Section['art']>['imageTreatment'],
              } })}><option value="full">大判</option><option value="inset">余白のある写真</option><option value="border">罫線の額装</option></select></Field>
            </>}
          </div>}
          <Field label="背景"><select value={section.tone} onChange={event => update({ tone: event.target.value as Section['tone'] })}>
            <option value="base">ベース</option><option value="surface">サーフェス</option><option value="primary">ブランド</option>
          </select></Field>
          {project.splitBrandPages && !navigation && <Field label="掲載するページ"><select value={section.page ?? 'index'} onChange={e => update({ page: e.target.value as Section['page'] })}>
            <option value="index">ホーム</option><option value="products">商品情報</option><option value="story">ブランドストーリー</option>
          </select></Field>}
          <Field label={`見出しサイズ ${section.headlineScale ?? 100}%`}><input type="range" min={80} max={145} value={section.headlineScale ?? 100} onChange={e => update({ headlineScale: e.target.valueAsNumber })} /></Field>
          <Field label={`本文サイズ ${section.bodySize ?? 16}px`}><input type="range" min={14} max={22} value={section.bodySize ?? 16} onChange={e => update({ bodySize: e.target.valueAsNumber })} /></Field>
          <div className="swatches">
            <Field label="セクションの背景色"><input type="color" value={section.customBackground ?? project.theme.background} onChange={e => update({ customBackground: e.target.value })} /></Field>
            <Field label="セクションの文字色"><input type="color" value={section.customText ?? project.theme.text} onChange={e => update({ customText: e.target.value })} /></Field>
          </div>
          <button className="button" disabled={!section.customBackground && !section.customText} onClick={() => update({ customBackground: undefined, customText: undefined })}>テーマの色に戻す</button>
          {!navigation && <Field label="書き出し時の演出"><select value={section.motion ?? 'none'} onChange={e => update({ motion: e.target.value as Section['motion'] })}>
            <option value="none">なし</option><option value="reveal">スクロール表示</option><option value="type">見出しの表示</option><option value="image">画像の表示</option>
          </select></Field>}
          {section.assetId && !navigation && section.type !== 'Video' && <label className="check"><input type="checkbox" checked={!!section.stage} onChange={e => update({ stage: e.target.checked })} />操作式の3D画像パネルを付ける</label>}
          <Field label="余白"><select value={section.spacing} onChange={event => update({ spacing: event.target.value as Section['spacing'] })}>
            <option value="compact">コンパクト</option><option value="normal">標準</option><option value="airy">ゆったり</option>
          </select></Field>
        </div>}
        <h3>ページ全体</h3>
        <TextField key={project.id + project.name} label="プロジェクト名" value={project.name} max={120}
          commit={name => updateProject(current => ({ ...current, name }))} />
        <TextField key={project.id + project.description} label="ページの説明" value={project.description} max={300} multiline
          commit={description => updateProject(current => ({ ...current, description }))} />
        <Field label="見出しの書体"><select value={project.theme.typography}
          onChange={event => updateProject(current => ({ ...current, theme: { ...current.theme, typography: event.target.value as Project['theme']['typography'] } }))}>
          <option value="serif">明朝／セリフ</option><option value="sans">ゴシック／サンセリフ</option>
        </select></Field>
        <div className="swatches">
          {([
            ['background', '背景'], ['surface', 'サーフェス'], ['text', '本文'],
            ['primary', 'ブランド'], ['accent', 'CTA'], ['onPrimary', 'ブランド上の文字'],
          ] as const).map(([key, label]) => <Field key={key} label={label}>
            <input type="color" value={project.theme[key]}
              onChange={event => updateProject(current => ({ ...current, theme: { ...current.theme, [key]: event.target.value } }))} />
          </Field>)}
        </div>
      </>}
    </div>
  </aside>
}
