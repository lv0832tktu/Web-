import { load } from 'cheerio'
import { observeWebsite } from '../design/observations'
import { publicUrl, type Fact, type ReferenceAnalysis } from './schema'

type ObjectValue = Record<string, unknown>
const isObject = (value: unknown): value is ObjectValue => !!value && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown) => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
const clean = (value: string, limit = 1200) => value.replace(/\s+/g, ' ').trim().slice(0, limit)
function plainText(value: string) {
  if (!value.includes('<')) return value
  const inline = load(value.slice(0, 6000), {}, false)
  inline('script,style,iframe,template').remove()
  inline('br').replaceWith(' ')
  return inline.root().text()
}
const unique = (values: string[], max: number) => [...new Set(values.filter(Boolean))].slice(0, max)

function structured(value: unknown, depth = 0): ObjectValue[] {
  if (depth > 8) return []
  if (Array.isArray(value)) return value.slice(0, 50).flatMap(part => structured(part, depth + 1))
  if (!isObject(value)) return []
  return [value, ...structured(value['@graph'], depth + 1), ...structured(value.mainEntity, depth + 1)]
}

export function extractPage(html: string, url: string, css = '') {
  const $ = load(html)
  const nodes = $('script[type="application/ld+json"]').slice(0, 30).toArray().flatMap(node => {
    try { return structured(JSON.parse($(node).text())) } catch { return [] }
  })
  const product = nodes.find(node => [node['@type']].flat().some(type => typeof type === 'string' && /(?:^|\/)Product$/.test(type)))
  const offer = [product?.offers].flat().find(isObject)
  const meta = (name: string) => $(`meta[property="${name}"],meta[name="${name}"]`).first().attr('content') ?? ''
  const facts: Fact[] = []
  const retrievedAt = new Date().toISOString()
  function fact(field: Fact['field'], text: string, confidence: number) {
    const value = clean(plainText(text))
    if (value && !facts.some(item => item.field === field && item.value === value)) {
      facts.push({ field, value, confidence, source: url, retrievedAt, status: 'needs-confirmation' })
    }
  }
  fact('name', string(product?.name) || meta('og:title') || $('h1').first().text() || $('title').text(), product ? .9 : .5)
  const description = string(product?.description) || meta('og:description') || meta('description')
  fact('description', description, product ? .85 : .5)
  if (/効果|実証|治療|効能|改善|予防|clinical|proven|guarantee/i.test(description)) fact('claim', description, .45)
  const price = string(offer?.price) || meta('product:price:amount')
  const currency = string(offer?.priceCurrency) || meta('product:price:currency')
  if (price) fact('price', [price, currency].filter(Boolean).join(' '), .85)
  for (const material of [product?.material, product?.scent]) {
    const values = [material].flat().map(string).filter(Boolean)
    if (values.length) fact('features', values.join('、'), .75)
  }
  const ingredients = [product?.ingredients].flat().map(string).filter(Boolean)
  if (ingredients.length) fact('ingredients', ingredients.join('、'), .75)
  const brand = isObject(product?.brand) ? string(product.brand.name) : string(product?.brand)
  if (brand) fact('brand', brand, .85)
  if (offer && string(offer.url)) {
    try {
      const offerUrl = new URL(string(offer.url), url)
      if (publicUrl.safeParse(offerUrl.href).success && !offerUrl.username && !offerUrl.password) fact('purchase', offerUrl.href, .65)
    } catch { /* Invalid offer URL. */ }
  }
  for (const property of [product?.additionalProperty].flat().filter(isObject).slice(0, 8)) {
    fact('features', [string(property.name), string(property.value)].filter(Boolean).join(' — '), .75)
  }
  for (const raw of unique([...([product?.image].flat().map(value => isObject(value) ? string(value.url) : string(value))), meta('og:image')], 8)) {
    try {
      const candidate = new URL(raw, url)
      if (publicUrl.safeParse(candidate.href).success && !candidate.username && !candidate.password) fact('image', candidate.href, .7)
    } catch { /* Invalid metadata. */ }
  }
  const style = css + '\n' + $('style').slice(0, 20).text() + '\n' +
    $('[style]').slice(0, 160).toArray().map(node => $(node).attr('style')).join('; ')
  const palette = unique((style.match(/#[a-f\d]{3,8}\b|rgba?\([\d.,% /]+\)|hsla?\([\d.,% /]+\)/gi) ?? [])
    .map(value => value.toLowerCase()).filter(value => value.length <= 40), 12)
  const typography = unique([...style.matchAll(/\b(font-family|font-size|font-weight|line-height|letter-spacing)\s*:\s*([^;}{]{1,88})/gi)]
    .map(match => clean(`${match[1]}: ${match[2]}`, 120)), 10)
  const spacing = unique([...style.matchAll(/\b((?:padding|margin)(?:-block|-inline|-top|-bottom)?|(?:row-|column-)?gap)\s*:\s*([^;}{]{1,46})/gi)]
    .map(match => clean(`${match[1]}: ${match[2]}`, 70)), 10)
  const blocks = $('header,main,section,article,footer,h1,h2,h3,details,nav').slice(0, 24).toArray().map(node => {
    const part = $(node)
    const signals = [part.attr('id'), part.attr('class'), /^h[1-3]$/.test(node.tagName) ? part.text().slice(0, 100) : ''].join(' ')
    const role = /hero|first.?view|ファーストビュー/i.test(signals) ? 'hero'
      : /faq|よくある質問/i.test(signals) ? 'faq'
      : /review|voice|testimonial|口コミ/i.test(signals) ? 'testimonial'
      : /cta|offer|buy|購入/i.test(signals) ? 'conversion'
      : /benefit|feature|特徴|特長/i.test(signals) ? 'benefits'
      : /story|concept|ブランド/i.test(signals) ? 'story' : ''
    return role ? `${node.tagName} / ${role}` : node.tagName
  })
  const images = $('img').toArray()
  const media = { images: images.length, videos: $('video').length, landscape: 0, portrait: 0, square: 0 }
  for (const image of images) {
    const width = Number($(image).attr('width'))
    const height = Number($(image).attr('height'))
    if (!width || !height) continue
    if (width / height > 1.2) media.landscape++
    else if (height / width > 1.2) media.portrait++
    else media.square++
  }
  const analysis: ReferenceAnalysis = {
    url, retrievedAt, blocks, palette, typography, spacing, media,
    ctas: $('button,a[role="button"],a[class*="cta"],a[class*="button"]').length,
    design: observeWebsite($, css, blocks),
  }
  return { facts, analysis }
}

export function styleLinks(html: string, source: string) {
  const $ = load(html)
  const origin = new URL(source).origin
  return $('link[rel="stylesheet"][href]').toArray().flatMap(node => {
    try {
      const url = new URL($(node).attr('href')!, source)
      return url.origin === origin ? [url.href] : []
    } catch { return [] }
  }).slice(0, 2)
}
