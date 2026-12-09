import { link, type Asset, type Project, type Section, type SectionType } from './contracts'
import { library, newSection } from './library'
import { applyCreative } from './research/creative'
import type { Creative, Fact } from './research/schema'

const publishedFacts = (project: Project) => {
  const facts = project.research?.facts ?? []
  return facts.filter(fact => fact.status !== 'needs-confirmation' &&
    !facts.some(claim => claim.field === 'claim' && claim.value === fact.value && claim.status === 'needs-confirmation'))
}

export const pageLabels = { index: 'ホーム', products: '商品情報', story: 'ブランドストーリー' } as const
export type SitePage = keyof typeof pageLabels
const productTypes = new Set<SectionType>(['ProductRail', 'ProductDetails', 'IngredientFeature', 'IngredientGrid', 'Benefits', 'HowToUse', 'Offer', 'FAQ', 'Comparison'])
const storyTypes = new Set<SectionType>(['BrandStory', 'Lifestyle', 'EditorialImageText', 'Video'])
const dividers = /[\r\n]+/
const approved = (fact: Fact) => ({ field: fact.field, value: fact.value, source: fact.source })

export function sectionsForPage(project: Project, page: SitePage) {
  return project.order.map(id => project.sections[id]).filter(section =>
    section.type === 'Header' || section.type === 'Footer' || !project.splitBrandPages || (section.page ?? 'index') === page)
}

export function selectAsset(project: Project, section: Section): Asset | undefined {
  const eligible = Object.values(project.assets).filter(asset => asset.purpose !== 'reference')
  return eligible.find(asset => asset.purpose === section.type)
    ?? (section.type === 'Hero' ? eligible.find(asset => asset.purpose === 'product') : undefined)
}

const titleByType: Partial<Record<SectionType, string>> = {
  Hero: '商品について', ProductDetails: '商品情報', ProductRail: '商品を見る', BrandStory: 'ブランドについて',
  Benefits: '商品の特長', IngredientFeature: '素材と成分', IngredientGrid: '原材料', HowToUse: '使い方',
  FAQ: 'よくある質問', Offer: 'ご購入について', CTA: '商品を詳しく見る', Lifestyle: '使う場面',
}

export function composeSection(project: Project, section: Section, refresh = false): Section {
  if (section.type === 'Testimonial' || section.type === 'Awards') return section
  const facts = publishedFacts(project)
  const nameFact = facts.find(fact => fact.field === 'name')
  const name = nameFact?.value ?? project.research?.productName?.trim() ?? project.name
  const evidence: Fact[] = []
  const take = (field: Fact['field'], limit = 8) => {
    const result = facts.filter(fact => fact.field === field).slice(0, limit)
    evidence.push(...result)
    return result
  }
  const one = (field: Fact['field']) => take(field, 1)[0]?.value ?? ''
  const rows = (field: Fact['field'], label: string) => take(field).map((fact, i) => ({
    title: label || `特長 ${i + 1}`, text: fact.value,
  }))
  const targetPage = section.page === 'products' ? 'products' : 'index'
  const ctaSection = project.order.map(id => project.sections[id]).find(item =>
    item.type === 'CTA' && !item.hidden && item.id !== section.id && (item.page ?? 'index') === targetPage)
  const purchase = facts.find(fact => fact.field === 'purchase' && !!fact.value && link.safeParse(fact.value).success && /^https?:\/\//.test(fact.value))
  let heading = titleByType[section.type] ?? ''
  let body = ''
  let cta = ''
  let href = ''
  let items: Section['items'] = []
  if (section.type === 'Header' || section.type === 'Footer' || section.type === 'Hero') {
    heading = name || project.name
    if (nameFact) evidence.push(nameFact)
  }
  switch (section.type) {
    case 'Hero':
      body = one('description')
      if (purchase || ctaSection && !!(ctaSection.heading || ctaSection.body || ctaSection.href || project.research?.productUrl || facts.some(fact => fact.field === 'price'))) {
        cta = '商品を見る'
        href = purchase?.value ?? '#' + ctaSection!.id
        if (purchase) evidence.push(purchase)
      }
      break
    case 'BrandStory':
      body = one('brand')
      break
    case 'ProductDetails':
      items = [...rows('name', '商品名'), ...rows('price', '価格')]
      body = one('description')
      break
    case 'ProductRail':
      body = one('description')
      break
    case 'Benefits':
      items = rows('features', '')
      break
    case 'IngredientFeature':
      body = one('ingredients')
      break
    case 'IngredientGrid':
      items = rows('ingredients', '原材料')
      break
    case 'HowToUse':
      items = take('usage').flatMap(fact => fact.value.split(dividers)).filter(Boolean).slice(0, 20)
        .map((text, i) => ({ title: `手順 ${i + 1}`, text }))
      break
    case 'FAQ':
      items = take('faq').flatMap(fact => {
        const [question, ...answer] = fact.value.split(dividers)
        return question && answer.some(Boolean) ? [{ title: question.slice(0, 240), text: answer.join('\n') }] : []
      })
      break
    case 'Offer':
    case 'CTA':
      body = one('price')
      if (purchase) {
        evidence.push(purchase)
        cta = section.type === 'CTA' ? '商品ページへ' : '購入先を見る'
        href = purchase.value
      } else if (section.type === 'CTA' && project.research?.productUrl && link.safeParse(project.research.productUrl.trim()).success) {
        cta = '公式の商品情報を見る'
        href = project.research.productUrl.trim()
      }
      break
  }
  const asset = section.assetId ? project.assets[section.assetId] : selectAsset(project, section)
  const enough = body || items.length || cta || asset || ['Header', 'Footer', 'Hero'].includes(section.type)
  const result = {
    ...section,
    heading: (refresh ? (enough ? heading : '') : section.heading || (enough ? heading : '')).slice(0, 240),
    body: refresh ? body : section.body || body,
    items: refresh ? items : section.items.length ? section.items : items,
    cta: refresh ? cta : section.cta || cta,
    href: refresh ? href : section.href || href,
    assetId: asset?.id ?? null,
    alt: section.alt,
    fit: asset && (asset.purpose === 'product' || asset.generation?.review.productComposite) ? 'contain' as const : section.fit,
  }
  const used = evidence.filter(fact =>
    [result.heading, result.body, result.href, ...result.items.flatMap(item => [item.title, item.text])].some(field => field.includes(fact.value) ||
      (fact.field === 'faq' || fact.field === 'usage') && fact.value.split(dividers).some(part => part && field === part)))
  return {
    ...result,
    evidence: [...new Map([...(refresh ? [] : section.evidence ?? []), ...used.map(approved)]
      .map(fact => [JSON.stringify(fact), fact])).values()].slice(0, 20),
    sources: [...new Set([...(refresh ? [] : section.sources), ...used.flatMap(fact =>
      fact.source?.startsWith('https://') ? [fact.source] : [])])].slice(0, 10),
  }
}

export function buildComposition(project: Project, creative: Creative, splitPages: boolean): Project {
  if (!creative.approvedAt) return project
  const planned = applyCreative(project, creative)
  const base = project.design ? {
    ...planned, theme: project.theme,
    sections: Object.fromEntries(planned.order.map(id => [id, project.sections[id] ?? planned.sections[id]])),
  } : planned
  const facts = publishedFacts(project)
  const content: Partial<Record<Fact['field'], SectionType>> = {
    description: 'ProductDetails', ingredients: 'IngredientFeature', features: 'Benefits',
    usage: 'HowToUse', faq: 'FAQ', price: 'Offer', brand: 'BrandStory',
  }
  const types = new Set(base.order.map(id => base.sections[id].type))
  const additions = [...new Set(facts.flatMap(fact => content[fact.field] ? [content[fact.field]!] : []))]
    .filter(type => !types.has(type))
  if (!types.has('ProductDetails')) additions.unshift('ProductDetails')
  if (project.type === 'brand' && !types.has('BrandStory') && !additions.includes('BrandStory')) additions.push('BrandStory')
  const layout = additions.filter((type, i, all) => all.indexOf(type) === i)
  const sections = base.order.map(id => base.sections[id])
  const insertAt = sections.findIndex(section => section.type === 'CTA' || section.type === 'Footer')
  const newSections = layout.slice(0, 100 - sections.length).map(type => newSection(type))
  sections.splice(insertAt >= 0 ? insertAt : sections.length, 0, ...newSections)
  const split = splitPages && project.type === 'brand'
  const prepared = sections.map(section => ({
    ...section,
    page: split && productTypes.has(section.type) ? 'products' as const
      : split && storyTypes.has(section.type) ? 'story' as const : 'index' as const,
  }))
  const updated = { ...base, splitBrandPages: split, order: prepared.map(section => section.id),
    sections: Object.fromEntries(prepared.map(section => [section.id, section])) }
  const filled = prepared.map(section => composeSection(updated, section))
  if (split) {
    const pages = (['products', 'story'] as const).filter(page => filled.some(section =>
      section.page === page && !!(section.heading || section.body || section.assetId || section.items.length)))
    for (const section of filled) {
      if (section.type === 'Header' && !section.items.length) {
        section.items = [{ title: 'ホーム', text: 'index.html' }, ...pages.map(page => ({
          title: pageLabels[page], text: page + '.html',
        }))]
      }
      const current = section.page ?? 'index'
      const shared = section.type === 'Header' || section.type === 'Footer'
      const rebase = (href: string) => {
        if (!href.startsWith('#')) return href
        const destination = filled.find(item => '#' + item.id === href && !item.hidden)
        const target = destination?.page ?? 'index'
        if (!destination || ['Header', 'Footer'].includes(destination.type)) return href
        const acrossPage = target !== current || shared
        return acrossPage && (target === 'index' || pages.some(page => page === target)) ? target + '.html' + href : href
      }
      section.href = rebase(section.href)
      if (shared) section.items = section.items.map(item => ({ ...item, text: rebase(item.text) }))
      if (section.type === 'Hero' && !section.cta && pages.includes('products')) {
        section.cta = '商品を見る'
        section.href = 'products.html'
      }
    }
  }
  const description = base.description || facts.find(fact => fact.field === 'description')?.value.slice(0, 300) || ''
  return { ...updated, description, sections: Object.fromEntries(filled.map(section => [section.id, section])) }
}

export function imageTasks(project: Project) {
  return project.order.map(id => project.sections[id]).filter(section =>
    !section.hidden && !section.assetId && library[section.type].image && !['Header', 'Video'].includes(section.type) &&
      (section.heading || section.body || section.items.length))
}
