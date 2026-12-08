'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project, Section } from '../lib/contracts'
import { sectionsForPage, type SitePage } from '../lib/composition'
import { renderPage } from '../lib/renderer'
import { readImage } from '../lib/storage'

export const modes = { desktop: 1440, tablet: 768, mobile: 375 } as const
export type Mode = keyof typeof modes

export function Canvas({ project, selected, mode, page, select, edit }: {
  project: Project
  selected: string | null
  mode: Mode
  page: SitePage
  select: (id: string) => void
  edit: (id: string, changes: Partial<Section>) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const scroll = useRef(0)
  const [width, setWidth] = useState(0)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const used = [...new Set(sectionsForPage(project, page).flatMap(section =>
    section.assetId && !section.hidden ? [section.assetId] : [],
  ))].sort().join(',')

  useEffect(() => {
    if (!host.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let current = true
    const created: string[] = []
    void Promise.all(used.split(',').filter(Boolean).map(async id => {
      try {
        const blob = await readImage(id, true)
        if (!blob || !current) return []
        const url = URL.createObjectURL(blob)
        created.push(url)
        return [[id, url]]
      } catch {
        return []
      }
    })).then(entries => { if (current) setUrls(Object.fromEntries(entries.flat())) })
    return () => {
      current = false
      created.forEach(url => URL.revokeObjectURL(url))
    }
  }, [used])

  const html = useMemo(() => renderPage(project, urls, { editing: true, page }), [project, urls, page])
  const scale = Math.min(1, (width || modes[mode]) / modes[mode])
  const handlers = useRef({ selected, edit, select })
  useEffect(() => { handlers.current = { selected, edit, select } }, [selected, edit, select])

  function highlight(id: string | null) {
    const doc = frame.current?.contentDocument
    doc?.querySelector('[data-selected]')?.removeAttribute('data-selected')
    if (id) doc?.getElementById(id)?.setAttribute('data-selected', '')
  }

  useEffect(() => { highlight(selected) }, [selected])

  useEffect(() => {
    const iframe = frame.current
    if (!iframe) return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const wired = new WeakSet<Document>()

    function wire() {
      const doc = iframe?.contentDocument
      if (!doc?.querySelector('[data-section]') || wired.has(doc)) return
      wired.add(doc)
      doc.defaultView?.scrollTo(0, scroll.current)
      highlight(handlers.current.selected)
      doc.addEventListener('scroll', () => { scroll.current = doc.defaultView?.scrollY ?? 0 }, { ...options, passive: true })
      doc.addEventListener('click', event => {
        const target = event.target as HTMLElement
        if (target.closest('a')) event.preventDefault()
        const section = target.closest<HTMLElement>('[data-section]')
        if (section) handlers.current.select(section.id)
      }, options)
      doc.addEventListener('dblclick', event => {
        const element = (event.target as HTMLElement).closest<HTMLElement>('[data-edit]')
        const section = element?.closest<HTMLElement>('[data-section]')
        const field = element?.dataset.edit
        if (!element || !section || (field !== 'heading' && field !== 'body' && field !== 'eyebrow')) return
        if (element.isContentEditable) return
        const original = element.textContent ?? ''
        const placeholder = element.hasAttribute('data-placeholder')
        if (placeholder) element.textContent = ''
        element.contentEditable = 'plaintext-only'
        element.focus()
        const input = new AbortController()
        let cancelled = false
        element.addEventListener('blur', () => {
          const limit = field === 'heading' ? 240 : field === 'eyebrow' ? 100 : 4000
          const value = (element.innerText ?? '').slice(0, limit)
          element.contentEditable = 'inherit'
          input.abort()
          if (cancelled || (placeholder && !value)) element.textContent = original
          else if (value !== original || placeholder) handlers.current.edit(section.id, { [field]: value })
        }, { ...options, once: true })
        element.addEventListener('keydown', key => {
          if (key.key === 'Escape') {
            cancelled = true
            element.blur()
          }
          if (key.key === 'Enter' && (key.ctrlKey || key.metaKey)) {
            key.preventDefault()
            element.blur()
          }
        }, { signal: input.signal })
      }, options)
    }
    iframe.addEventListener('load', wire, options)
    wire()
    return () => controller.abort()
  }, [])

  return <div className="canvas-available" ref={host}>
    <div className="page-frame" style={{ width: modes[mode] * scale }}>
      <iframe ref={frame} srcDoc={html} title="ページプレビュー" sandbox="allow-same-origin"
        style={{ width: modes[mode], height: `calc(var(--frame-height) / ${scale})`, transform: `scale(${scale})` }} />
    </div>
  </div>
}
