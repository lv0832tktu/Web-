import { contrastRatio, readableOn } from '../colors'
import { sectionsForPage } from '../composition'
import type { Project, Section } from '../contracts'
import { canRender, hasPublishedContent } from '../renderer'
import { publishedPages } from './site'

export type Finding = {
  code: string
  severity: 'error' | 'warning'
  message: string
  page?: string
  viewport?: number
  sectionId?: string
}
export type QualityReport = {
  findings: Finding[]
  fixes: string[]
  measurements: { page: string; viewport: number; height: number; loadMs: number; lcpMs: number | null; cls: number; requests: number; transferredBytes: number }[]
  files: string[]
}

const active = (section: Section) => canRender(section) && hasPublishedContent(section)

export function inspectContent(project: Project): Finding[] {
  const findings: Finding[] = []
  const snippets = project.research?.facts ?? []
  for (const id of project.order) {
    const section = project.sections[id]
    if (!active(section)) continue
    const add = (code: string, severity: Finding['severity'], message: string) => findings.push({ code, severity, message, sectionId: id })
    if (section.assetId) {
      const asset = project.assets[section.assetId]
      if (asset.purpose === 'reference') add('reference-image', 'error', '分析専用の参考画像が掲載されています。権利を確認した制作素材へ差し替えてください。')
      if (!section.alt.trim() && !(section.type === 'Video' && section.video)) add('alt', 'error', '画像の代替テキストを確認してください。')
      if (!asset.license.trim()) add('license', 'error', '画像素材の利用条件を確認してください。')
    }
    const copy = [section.heading, section.body, section.href, ...section.items.flatMap(item => [item.title, item.text])].join('\n')
    for (const evidence of section.evidence ?? []) {
      if (!snippets.some(fact => fact.field === evidence.field && fact.value === evidence.value &&
          fact.source === evidence.source && fact.status !== 'needs-confirmation')) {
        add('stale-fact', 'error', '掲載した商品情報の確認状態が変わりました。出典を再確認してください。')
      }
    }
    for (const snippet of snippets) {
      if (snippet.field !== 'image' && snippet.status === 'needs-confirmation' &&
          (snippet.field === 'price' || snippet.value.length >= 8) && copy.includes(snippet.value)) {
        add('unconfirmed-fact', 'error', '未確認の商品情報と一致する文章が含まれます。')
      }
    }
    if (!section.href && section.cta.trim()) add('cta-link', 'error', 'CTA のリンク先を指定してください。')
    if (section.type === 'FAQ' && section.items.some(item => !!item.title.trim() !== !!item.text.trim())) {
      add('faq-content', 'error', 'FAQ に質問または回答が空の項目があります。')
    }
    const bg = section.customBackground ?? (section.tone === 'primary' ? project.theme.primary
      : section.tone === 'surface' ? project.theme.surface : project.theme.background)
    const text = section.customText ?? (section.tone === 'primary' ? project.theme.onPrimary : project.theme.text)
    if (contrastRatio(text, bg) < 4.5) add('contrast', 'error', 'セクションの文字コントラストが4.5:1未満です。')
  }
  if (contrastRatio(project.theme.accent, project.theme.onAccent ?? project.theme.onPrimary) < 4.5) {
    findings.push({ code: 'cta-contrast', severity: 'error', message: 'CTA の文字コントラストが4.5:1未満です。' })
  }
  if (!project.description.trim()) findings.push({ code: 'description', severity: 'warning', message: 'ページの説明が未入力です。' })
  if (!project.research?.facts.some(fact => fact.status !== 'needs-confirmation')) {
    findings.push({ code: 'fact-review', severity: 'warning', message: '確認済みの商品情報がありません。掲載内容は公開前に目視確認してください。' })
  }
  return findings
}

export function repairProject(project: Project): { project: Project; fixes: string[] } {
  const fixes: string[] = []
  const paths = new Map<string, string[]>()
  for (const page of publishedPages(project)) {
    for (const section of sectionsForPage(project, page).filter(active)) {
      paths.set(section.id, [...(paths.get(section.id) ?? []), page])
    }
  }
  const knownAlts = new Map<string, Set<string>>()
  for (const section of Object.values(project.sections)) {
    if (section.assetId && section.alt.trim()) {
      knownAlts.set(section.assetId, new Set([...(knownAlts.get(section.assetId) ?? []), section.alt.trim()]))
    }
  }
  const sections = Object.fromEntries(project.order.map(id => {
    const section = project.sections[id]
    if (!active(section)) return [id, section]
    const next = { ...section }
    const location = paths.get(id) ?? []
    const resolve = (href: string) => {
      const anchor = href.match(/^(?:(?:index|products|story)\.html)?#([a-z0-9-]+)$/i)
      if (!anchor || anchor[1] === 'main-content') return href
      const pages = paths.get(anchor[1])
      if (!pages?.length) return href
      if (href.startsWith('#') && location.every(page => pages.includes(page))) return href
      if (pages.some(page => href === page + '.html#' + anchor[1])) return href
      fixes.push('ページを移動したセクションへのリンクを更新')
      return pages[0] + '.html#' + anchor[1]
    }
    next.href = resolve(section.href)
    if (section.type === 'Header' || section.type === 'Footer') {
      next.items = section.items.map(item => ({ ...item, text: resolve(item.text) }))
    }
    if (section.assetId && !section.alt.trim()) {
      const alts = [...(knownAlts.get(section.assetId) ?? [])]
      if (alts.length === 1) {
        next.alt = alts[0]
        fixes.push('同一画像の設定済み代替テキストを補完')
      }
    }
    if (section.assetId && section.fit === 'cover') {
      const asset = project.assets[section.assetId]
      const imageRatio = asset.width / asset.height
      const product = asset.purpose === 'product' || asset.generation?.review.productComposite
      const cropRisk = ['split', 'reverse'].includes(section.variant) && (imageRatio < .72 || imageRatio > 1.07) ||
        section.variant === 'feature' && (imageRatio < 1.4 || imageRatio > 2.2)
      if (product && cropRisk) {
        next.fit = 'contain'
        fixes.push('商品全体を表示してパッケージのトリミングを防止')
      }
    }
    const bg = section.customBackground ?? (section.tone === 'primary' ? project.theme.primary
      : section.tone === 'surface' ? project.theme.surface : project.theme.background)
    const text = section.customText ?? (section.tone === 'primary' ? project.theme.onPrimary : project.theme.text)
    if (contrastRatio(text, bg) < 4.5) {
      next.customText = readableOn(bg)
      fixes.push('セクションの文字コントラストを調整')
    }
    return [id, next]
  }))
  const theme = { ...project.theme }
  if (contrastRatio(theme.accent, theme.onAccent ?? theme.onPrimary) < 4.5) {
    theme.onAccent = readableOn(theme.accent)
    fixes.push('CTA の文字コントラストを調整')
  }
  let description = project.description
  if (!description.trim()) {
    const facts = project.research?.facts ?? []
    const verified = facts.find(fact => fact.field === 'description' && fact.status !== 'needs-confirmation' &&
      !facts.some(claim => claim.field === 'claim' && claim.value === fact.value && claim.status === 'needs-confirmation'))
    if (verified) {
      description = verified.value.slice(0, 300)
      fixes.push('確認済みの商品説明から SEO 説明文を補完')
    }
  }
  return { project: { ...project, sections, theme, description }, fixes: [...new Set(fixes)] }
}
