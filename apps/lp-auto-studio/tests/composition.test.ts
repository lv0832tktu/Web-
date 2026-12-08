import { expect, test } from 'vitest'
import { buildComposition, composeSection, sectionsForPage } from '../lib/composition'
import { newProject, newSection, terrace } from '../lib/library'
import { emptyResearch, type Fact } from '../lib/research/schema'
import { propose } from '../lib/research/creative'
import { buildSiteFiles, libraryNeeds, publishedPages } from '../lib/delivery/site'
import { inspectContent, repairProject } from '../lib/delivery/quality'
import { projectSchema } from '../lib/contracts'
import { strFromU8 } from 'fflate'

const time = new Date().toISOString()
const fact = (field: Fact['field'], value: string, status: Fact['status'] = 'verified'): Fact => ({
  field, value, status, source: 'https://example.org/product', retrievedAt: time, confidence: .9,
})

test('composes fact-first pages, separates references, and recomposes a single section', () => {
  const project = newProject('森の茶', 'brand')
  const referenceId = crypto.randomUUID()
  project.assets = {
    [terrace.id]: { ...terrace, purpose: 'product' },
    [referenceId]: { ...terrace, id: referenceId, purpose: 'reference' },
  }
  project.research = {
    ...emptyResearch, productName: '森の茶',
    facts: [fact('ingredients', '国産茶葉'), fact('usage', '湯を注ぐ\n3分待つ'), fact('faq', '容量は？\n100gです。'),
      fact('brand', '山の暮らしに着想を得たブランド。'), fact('description', '説明本文'), fact('price', '12345 円', 'needs-confirmation'),
      fact('purchase', 'https://example.org/product')],
  }
  const creative = propose(project.research, project.type)
  expect(buildComposition(project, creative, true)).toBe(project)
  const composed = buildComposition(project, { ...creative, approvedAt: time }, true)
  expect(projectSchema.safeParse(composed).success).toBe(true)
  expect(publishedPages(composed)).toEqual(['index', 'products', 'story'])
  const hero = Object.values(composed.sections).find(section => section.type === 'Hero')!
  expect(hero.assetId).toBe(terrace.id)
  expect(hero.body).toBe('説明本文')
  const ingredients = sectionsForPage(composed, 'products').find(section => section.type === 'IngredientFeature')!
  expect(ingredients.body).toBe('国産茶葉')
  expect(ingredients.evidence?.[0]?.source).toBe('https://example.org/product')
  expect(composeSection(composed, { ...ingredients, body: '旧稿' }, true)).toMatchObject({ id: ingredients.id, body: '国産茶葉' })
  const archive = buildSiteFiles(composed, {}, 'https://example.org/')
  expect(strFromU8(archive['products.html'])).not.toContain('12345 円')
  expect(strFromU8(archive['products.html'])).toContain('100gです。')
  expect(strFromU8(archive['story.html'])).toContain('山の暮らし')
  expect(strFromU8(archive['index.html'])).not.toContain(referenceId)
  expect(strFromU8(archive['index.html'])).toContain('class="cta-link"')
  expect(hero.fit).toBe('contain')
  expect(libraryNeeds(composed)).toEqual({ three: false, gsap: false })
  expect(propose({ ...project.research, productName: '谷の茶' }, 'brand').palette).not.toEqual(creative.palette)
})

test('repairs known anchor, alt and contrast evidence without inventing product information', () => {
  const project = newProject('珈琲', 'brand', true)
  project.splitBrandPages = true
  const hero = Object.values(project.sections).find(section => section.type === 'Hero')!
  const original = project.sections[hero.id]
  const story = Object.values(project.sections).find(section => section.type === 'BrandStory')!
  const detail = newSection('ProductDetails', { heading: '珈琲の詳細', page: 'products', assetId: terrace.id })
  project.order.splice(project.order.length - 1, 0, detail.id)
  project.sections[detail.id] = detail
  project.sections[story.id] = { ...story, page: 'story' }
  project.sections[hero.id] = { ...hero, customText: '#565656', customBackground: '#555555' }
  const repaired = repairProject(project)
  expect(repaired.fixes.length).toBeGreaterThanOrEqual(3)
  expect(repaired.project.sections[hero.id].href).toBe('story.html#' + story.id)
  expect(repaired.project.sections[detail.id].alt).toBe(original.alt)
  expect(inspectContent(repaired.project).some(problem => problem.code === 'contrast')).toBe(false)
  const edit = newProject('珈琲コピー', 'sales')
  const offer = Object.values(edit.sections).find(section => section.type === 'Offer')!
  edit.sections[offer.id] = { ...offer, body: '価格 1,200円', evidence: [{ field: 'price', value: '1,200円', source: null }] }
  expect(inspectContent(edit).some(problem => problem.code === 'stale-fact')).toBe(true)
})
