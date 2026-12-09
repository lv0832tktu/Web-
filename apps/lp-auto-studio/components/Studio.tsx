'use client'

import dynamic from 'next/dynamic'
import { arrayMove } from '@dnd-kit/sortable'
import { Check, ChevronDown, Clock3, Download, FolderOpen, Layers3, Monitor, Plus, Redo2, Smartphone, Tablet, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { projectSchema, sectionTypes, type Asset, type Project, type Section, type SectionType } from '../lib/contracts'
import { composeSection, pageLabels, sectionsForPage, type SitePage } from '../lib/composition'
import { designDocument } from '../lib/design/apply'
import { observeReferencePhoto } from '../lib/design/photo'
import { useEditor } from '../lib/editor-store'
import { inspectImage, referenceBrightness } from '../lib/images'
import { library, newProject, newSection } from '../lib/library'
import { listDrafts, saveDraft, saveImage, versions } from '../lib/storage'
import { Canvas, type Mode } from './Canvas'
import { Inspector } from './Inspector'
import { Outline } from './Outline'
import { ResearchPanel } from './ResearchPanel'

const WorkflowPanel = dynamic(() => import('./WorkflowPanel').then(module => module.WorkflowPanel))
const CreativeImagePanel = dynamic(() => import('./CreativeImagePanel').then(module => module.CreativeImagePanel))
const DesignPanel = dynamic(() => import('./DesignPanel').then(module => module.DesignPanel))
const DeliveryPanel = dynamic(() => import('./DeliveryPanel').then(module => module.DeliveryPanel))
const GenerationPanel = dynamic(() => import('./GenerationPanel').then(module => module.GenerationPanel))

type DialogType = 'projects' | 'new' | 'library' | 'history' | 'research' | 'generation' | 'delivery' | 'design' | 'creative-image' | 'workflow'
const lastProjectKey = 'lp-auto-studio-active'

function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={close}>
    <div className="dialog-heading"><h2 id="dialog-title">{title}</h2>
      <button className="icon" onClick={close} aria-label="閉じる"><X size={20} /></button>
    </div>
    {children}
  </dialog>
}

export function Studio() {
  const { project, selected, past, future, open, select, change, undo, redo } = useEditor()
  const [manualPage, setPage] = useState<SitePage>('index')
  const [mode, setMode] = useState<Mode>('desktop')
  const [dialog, setDialog] = useState<DialogType | null>(null)
  const [drafts, setDrafts] = useState<Project[]>([])
  const [history, setHistory] = useState<Project[]>([])
  const [status, setStatus] = useState('読み込み中')
  const [editSeed, setEditSeed] = useState<Blob | null>(null)
  const [revisionSeed, setRevisionSeed] = useState('')
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const pending = useRef<Promise<void>>(Promise.resolve())
  const booted = useRef(false)
  const failed = useRef(false)

  const fail = useCallback((reason: unknown) => {
    setError(reason instanceof Error ? reason.message : String(reason))
  }, [])

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    if (window.matchMedia('(max-width: 620px)').matches) setMode('mobile')
    listDrafts().then(saved => {
      let last = ''
      try { last = localStorage.getItem(lastProjectKey) ?? '' } catch { /* IndexedDB is the source of truth. */ }
      const initial = saved.find(item => item.id === last) ?? saved[0]
      open(initial ?? newProject('海鳴り珈琲', 'brand', true))
    }).catch(reason => {
      failed.current = true
      fail(reason)
      open(newProject('海鳴り珈琲', 'brand', true))
    })
  }, [fail, open])

  const persist = useCallback((document: Project) => {
    setStatus('保存中')
    const saving = pending.current.catch(() => {}).then(() => saveDraft(document))
    pending.current = saving
    saving.then(() => {
      if (pending.current === saving) setStatus('このブラウザーに保存済み')
    }).catch(() => {
      if (pending.current === saving) {
        setStatus('保存できませんでした')
        setError('下書きの保存に失敗しました。ブラウザーの保存領域を確認してください。')
      }
    })
    return saving
  }, [])

  useEffect(() => {
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (state.project && state.project !== previous.project) {
        try { localStorage.setItem(lastProjectKey, state.project.id) } catch { /* IndexedDB is the source of truth. */ }
        if (!failed.current) void persist(state.project)
        else setStatus('保存できませんでした')
      }
    })
    return unsubscribe
  }, [persist])

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const target = event.target as HTMLElement
      if (target?.closest('input,textarea,select,[contenteditable=true]')) return
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [redo, undo])

  function updateProject(update: (current: Project) => Project) {
    const current = useEditor.getState().project
    if (!current) return
    const result = projectSchema.safeParse(update(current))
    if (!result.success) {
      setError(result.error.issues[0]?.message === 'Invalid URL'
        ? '有効な HTTPS URL を入力してください。'
        : '入力を保存できません。必須項目、文字数、URL を確認してください。')
      return
    }
    setError('')
    const approval = result.data.design?.approval
    if (approval && current.design?.approval?.fingerprint === approval.fingerprint &&
        designDocument(result.data) !== designDocument(current)) {
      delete result.data.design?.approval
    }
    change(() => result.data)
  }

  function edit(id: string, changes: Partial<Section>) {
    updateProject(current => {
      const previous = current.sections[id]
      if (!previous) return current
      const verified = ('heading' in changes || 'body' in changes || 'items' in changes) ? false : previous.verified
      return { ...current, sections: { ...current.sections, [id]: { ...previous, verified, ...changes } } }
    })
  }

  async function upload(id: string, file: File, license: string) {
    const projectId = useEditor.getState().project?.id
    try {
      const { asset, thumbnail } = await inspectImage(file, license)
      await saveImage(asset.id, file.slice(0, file.size, asset.mime), thumbnail)
      if (useEditor.getState().project?.id !== projectId) return
      updateProject(current => {
        const section = current.sections[id]
        if (!section) return current
        return {
          ...current,
          assets: { ...current.assets, [asset.id]: asset },
          sections: { ...current.sections, [id]: { ...section, assetId: asset.id, alt: '', focalX: 50, focalY: 50 } },
        }
      })
    } catch (reason) { fail(reason) }
  }

  async function addResearchAsset(file: File, purpose: Asset['purpose'], license: string) {
    const currentId = useEditor.getState().project?.id
    const { asset, thumbnail } = await inspectImage(file, license)
    const analysis = purpose === 'reference' ? await Promise.all([
      referenceBrightness(thumbnail ?? file), observeReferencePhoto(thumbnail ?? file),
    ]) : undefined
    const brightness = analysis?.[0] ?? 127
    const design = analysis?.[1]
    await saveImage(asset.id, file.slice(0, file.size, asset.mime), thumbnail)
    if (useEditor.getState().project?.id !== currentId) throw new Error('適用先のプロジェクトが変わりました。')
    updateProject(current => ({ ...current, assets: { ...current.assets, [asset.id]: { ...asset, purpose } } }))
    return { id: asset.id, width: asset.width, height: asset.height, brightness, design }
  }

  async function retainCutout(file: File) {
    const currentId = useEditor.getState().project?.id
    const { asset, thumbnail } = await inspectImage(file, '商品とロゴの利用許諾をユーザーが確認')
    await saveImage(asset.id, file, thumbnail)
    if (useEditor.getState().project?.id !== currentId) throw new Error('適用先のプロジェクトが変わりました。')
    updateProject(current => ({ ...current, assets: { ...current.assets, [asset.id]: asset } }))
    return asset.id
  }

  async function applyGenerated(id: string, file: File, generation: Asset['generation'], alt: string, license: string) {
    const projectId = useEditor.getState().project?.id
    const { asset, thumbnail } = await inspectImage(file, license)
    const created = { ...asset, source: generation ? `クラウド画像生成: ${generation.model}` : 'スタジオで取り込んだ素材を編集・合成', generation }
    await saveImage(asset.id, file, thumbnail)
    if (useEditor.getState().project?.id !== projectId) throw new Error('適用先のプロジェクトが変わりました。')
    updateProject(current => {
      if (!current.sections[id]) throw new Error('適用先のセクションが見つかりません。')
      return {
        ...current,
        assets: { ...current.assets, [asset.id]: created },
        sections: { ...current.sections, [id]: { ...current.sections[id], assetId: asset.id, alt, fit: !generation || generation.review.productComposite ? 'contain' : 'cover', focalX: 50, focalY: 50 } },
      }
    })
  }

  function move(source: string, target: string) {
    updateProject(current => {
      const from = current.order.indexOf(source)
      const to = current.order.indexOf(target)
      return from >= 0 && to >= 0 ? { ...current, order: arrayMove(current.order, from, to) } : current
    })
  }

  function add(type: SectionType) {
    const section = newSection(type, { page: viewPage })
    updateProject(current => {
      const index = selected ? current.order.indexOf(selected) : -1
      const order = [...current.order]
      order.splice(index < 0 ? order.length : index + 1, 0, section.id)
      return { ...current, order, sections: { ...current.sections, [section.id]: section } }
    })
    if (useEditor.getState().project?.sections[section.id]) select(section.id)
    setDialog(null)
  }

  function sectionAction(action: 'up' | 'down' | 'duplicate' | 'hide' | 'delete') {
    if (!project || !selected) return
    const section = project.sections[selected]
    const index = project.order.indexOf(selected)
    if (action === 'up' || action === 'down') {
      const target = project.order[index + (action === 'up' ? -1 : 1)]
      if (target) move(selected, target)
    } else if (action === 'hide') edit(selected, { hidden: !section.hidden })
    else if (action === 'duplicate') {
      const copy = { ...section, id: crypto.randomUUID() }
      updateProject(current => {
        const order = [...current.order]
        order.splice(index + 1, 0, copy.id)
        return { ...current, order, sections: { ...current.sections, [copy.id]: copy } }
      })
      if (useEditor.getState().project?.sections[copy.id]) select(copy.id)
    } else {
      updateProject(current => {
        const sections = { ...current.sections }
        delete sections[selected]
        return { ...current, order: current.order.filter(id => id !== selected), sections }
      })
    }
  }

  async function browse(type: 'projects' | 'history') {
    try {
      await pending.current
      if (type === 'projects') setDrafts(await listDrafts())
      else if (project) setHistory(await versions(project.id))
      setDialog(type)
    } catch (reason) { fail(reason) }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    if (!name) return
    open(newProject(name, data.get('type') === 'sales' ? 'sales' : 'brand'))
    setError('')
    setDialog(null)
  }

  async function exportProject() {
    if (!project) return
    setExporting(true)
    setError('')
    try {
      const { exportWebsite } = await import('../lib/export')
      await exportWebsite(useEditor.getState().project ?? project)
    } catch (reason) { fail(reason) }
    finally { setExporting(false) }
  }

  const currentSection = selected && project ? project.sections[selected] : undefined
  const viewPage = project?.splitBrandPages ? manualPage : 'index'
  function selectPage(page: SitePage) {
    setPage(page)
    if (!project) return
    const section = sectionsForPage(project, page).find(item => !['Header', 'Footer'].includes(item.type))
    if (section) select(section.id)
  }
  function selectSection(id: string) {
    const section = project?.sections[id]
    if (section?.type !== 'Header' && section?.type !== 'Footer') setPage(section?.page ?? 'index')
    select(id)
  }
  const dialogTitle = { projects: 'プロジェクトを開く', new: 'プロジェクトを作成', library: 'セクションライブラリ', history: '保存履歴', research: 'リサーチと企画', generation: 'セクションの画像生成', delivery: '納品と品質検査', design: 'デザイン設計とレビュー', 'creative-image': '広告画像の編集と合成', workflow: '制作フロー' }
  return <div className="studio">
    <header className="topbar">
      <div className="brand"><span className="brand-icon"><Layers3 size={21} /></span><h1>LP Auto Studio</h1></div>
      <div className="project-nav">
        <button className="button project-name" onClick={() => void browse('projects')} disabled={!project}>
          <FolderOpen size={17} /><span>{project?.name ?? 'プロジェクト'}</span><ChevronDown size={14} />
        </button>
        <button className="icon" aria-label="新規プロジェクト" onClick={() => setDialog('new')} disabled={!project}><Plus size={20} /></button>
        <button className="button research-open" onClick={() => setDialog('research')} disabled={!project}>リサーチと企画</button>

        <button className="button workflow-open" onClick={() => setDialog('workflow')} disabled={!project}>制作フロー</button>
        <button className="button design-open" onClick={() => setDialog('design')} disabled={!project}>デザイン設計</button>
        <button className="button delivery-open" onClick={() => setDialog('delivery')} disabled={!project}>納品・品質検査</button>
      </div>
      <div className="top-actions">
        <span className="save-status" role="status">{status.endsWith('保存済み') && <Check size={15} />}{status}</span>
        <button className="icon" aria-label="保存履歴" onClick={() => void browse('history')} disabled={!project}><Clock3 size={18} /></button>
        <button className="button primary" disabled={!project || exporting} onClick={() => void exportProject()}>
          <Download size={17} />{exporting ? '書き出し中' : '書き出し'}
        </button>
      </div>
    </header>
    {error && <div className="error-banner" role="alert"><span>{error}</span><button className="icon" aria-label="エラーを閉じる" onClick={() => setError('')}><X size={16} /></button></div>}
    {project && <main className="workspace">
      <Outline key={'outline-' + project.id} project={project} selected={selected} select={selectSection} move={move} add={() => setDialog('library')} />
      <section className="canvas" aria-label="キャンバス">
        <div className="canvas-bar">
          <div className="canvas-title"><h2>キャンバス</h2><span>{project.type === 'brand' ? 'ブランドサイト' : '販売 LP'}</span></div>
          <div className="devices" aria-label="プレビュー端末">
            <button className="icon" aria-label="デスクトップ" aria-pressed={mode === 'desktop'} onClick={() => setMode('desktop')}><Monitor size={18} /></button>
            <button className="icon" aria-label="タブレット" aria-pressed={mode === 'tablet'} onClick={() => setMode('tablet')}><Tablet size={18} /></button>
            <button className="icon" aria-label="モバイル" aria-pressed={mode === 'mobile'} onClick={() => setMode('mobile')}><Smartphone size={18} /></button>
          </div>
          <div className="history-buttons">
            <button className="icon" aria-label="元に戻す" disabled={!past.length} onClick={undo}><Undo2 size={18} /></button>
            <button className="icon" aria-label="やり直す" disabled={!future.length} onClick={redo}><Redo2 size={18} /></button>
          </div>
        </div>
        {project.splitBrandPages && <nav className="site-pages" aria-label="サイト内ページ">
          {(Object.entries(pageLabels) as [SitePage, string][]).map(([page, label]) =>
            <button className="button" type="button" aria-pressed={viewPage === page} onClick={() => selectPage(page)} key={page}>{label}</button>)}
        </nav>}
        {project.order.length ? <Canvas key={project.id} project={project} selected={selected} mode={mode} page={viewPage} select={selectSection} edit={edit} />
          : <div className="canvas-empty"><button className="button" onClick={() => setDialog('library')}>セクションを追加</button></div>}
      </section>
      <Inspector key={'inspector-' + project.id} project={project} section={currentSection} update={changes => { if (selected) edit(selected, changes) }}
        updateProject={updateProject} upload={upload} action={sectionAction} generate={() => { setRevisionSeed(''); setDialog('generation') }}
        editImage={() => { setEditSeed(null); setDialog('creative-image') }}
        regenerate={() => currentSection && updateProject(current => ({
          ...current, sections: { ...current.sections, [currentSection.id]: composeSection(current, currentSection, true) },
        }))} />
    </main>}
    {dialog && <Dialog key={dialog} title={dialogTitle[dialog]} close={() => setDialog(null)}>
      {dialog === 'new' && <form onSubmit={create} className="dialog-form">
        <label className="field"><span>プロジェクト名</span><input name="name" required maxLength={120} autoFocus /></label>
        <fieldset><legend>プロジェクトの種類</legend>
          <label className="choice"><input type="radio" name="type" value="brand" defaultChecked />ブランドサイト</label>
          <label className="choice"><input type="radio" name="type" value="sales" />販売 LP</label>
        </fieldset>
        <button className="button primary" type="submit">作成する</button>
      </form>}
      {dialog === 'projects' && <div className="dialog-list">
        {drafts.map(draft => <button className="list-button" key={draft.id} onClick={() => { open(draft); setDialog(null); setError('') }}>
          <span>{draft.name}</span><small>{draft.type === 'brand' ? 'ブランドサイト' : '販売 LP'}</small>
        </button>)}
        <button className="button" onClick={() => setDialog('new')}><Plus size={16} />新規プロジェクト</button>
      </div>}
      {dialog === 'library' && <div className="dialog-list library">
        {sectionTypes.map(type => <button className="list-button" key={type} onClick={() => add(type)} disabled={project?.order.length === 100}>
          <span>{library[type].label}</span><small>{library[type].group}</small><Plus size={16} />
        </button>)}
      </div>}
      {dialog === 'workflow' && project && <WorkflowPanel project={project} update={updateProject} openResearch={()=>setDialog('research')}
        openEditor={id=>{selectSection(id);setEditSeed(null);setDialog('creative-image')}} apply={applyGenerated} />}
      {dialog === 'design' && project && <DesignPanel project={project} update={updateProject} />}
      {dialog === 'delivery' && project && <DeliveryPanel project={project} update={updateProject} locate={id => { selectSection(id); setDialog(null) }} />}
      {dialog === 'creative-image' && project && currentSection && <CreativeImagePanel project={project} section={currentSection} seed={editSeed}
        apply={(file, alt, license) => applyGenerated(currentSection.id, file, undefined, alt, license)}
        regenerate={prompt => { setRevisionSeed(prompt); setDialog('generation') }} />}
      {dialog === 'generation' && project && currentSection && <GenerationPanel project={project} section={currentSection} apply={applyGenerated} retainCutout={retainCutout} initialRevision={revisionSeed}
        editImage={image => { setEditSeed(image); setDialog('creative-image') }} />}
      {dialog === 'research' && project && <ResearchPanel project={project} update={updateProject} addAsset={addResearchAsset} generate={id => { selectSection(id); setRevisionSeed(''); setDialog('generation') }} />}
      {dialog === 'history' && <div className="dialog-list">
        {!history.length && <p className="hint">編集すると、以前の保存内容をここから復元できます。</p>}
        {history.map((version, index) => <button key={index} className="list-button" onClick={() => {
          updateProject(current => ({ ...version, assets: { ...current.assets, ...version.assets } }))
          setDialog(null)
        }}>
          <span>{new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(version.updatedAt))}</span>
          <small>{version.name} · 復元</small>
        </button>)}
      </div>}
    </Dialog>}
  </div>
}
