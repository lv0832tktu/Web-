import type { CheerioAPI } from 'cheerio'
import { generate, parse, walk, type CssNode } from 'css-tree'
import type { DesignAspect, DesignObservation } from './observation-schema'

const cssLimit = 340_000
const itemLimit = 12_000
const colorProperties = /^(?:color|background(?:-color)?|(?:border(?:-\w+)?|outline)(?:-color)?|fill|stroke|(?:box|text)-shadow|--(?:color|palette|accent|surface|brand|primary|secondary|bg|text)[\w-]*)$/
const shorten = (value: string, limit = 75) => value.replace(/\s+/g, ' ').trim().slice(0, limit)
const tally = <T extends string>(items: T[]) => {
  const counts = new Map<T, number>()
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}
const firstDistinct = (items: string[], count: number) => [...new Set(items)].slice(0, count)

function readDeclarations(styles: string) {
  try {
    return parseDeclarations(styles)
  } catch {
    return { entries: [], colors: [], keyframes: 0, motionPreference: false }
  }
}

function parseDeclarations(styles: string) {
  const entries: { name: string; value: string }[] = []
  const colors: string[] = []
  let keyframes = 0
  let motionPreference = false
  const ast = parse(styles.slice(0, cssLimit), { parseCustomProperty: true })
  walk(ast, node => {
    if (node.type === 'Atrule') {
      if (node.name.toLowerCase().endsWith('keyframes')) keyframes++
      if (node.name.toLowerCase() === 'media' && node.prelude && /prefers-reduced-motion/i.test(generate(node.prelude))) {
        motionPreference = true
      }
    }
    if (node.type === 'Declaration' && entries.length < itemLimit) {
      const name = node.property.toLowerCase()
      const value = generate(node.value).slice(0, 400)
      entries.push({ name, value })
      if (colorProperties.test(name) && colors.length < itemLimit) colors.push(...colorTokens(node.value))
    }
  })
  return { entries, colors, keyframes, motionPreference }
}

function colorTokens(value: CssNode) {
  const colors: string[] = []
  walk(value, function (node) {
    if (colors.length >= 40) return this.break
    if (node.type === 'Hash' && /^(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(node.value)) {
      const hex = node.value.toLowerCase()
      colors.push('#' + (hex.length <= 4 ? [...hex].map(character => character.repeat(2)).join('') : hex))
    } else if (node.type === 'Function' && /^(?:rgba?|hsla?)$/i.test(node.name)) {
      const token = generate(node).toLowerCase().replace(/\s+/g, '')
      if (token.length <= 40 && /^(?:rgb|hsl)a?\([-\d.,% /]+\)$/.test(token)) colors.push(token)
      return this.skip
    }
    if (node.type === 'Url' || node.type === 'String') return this.skip
  })
  return colors
}

function positionName(index: number, total: number) {
  return index < total / 3 ? '前半' : index < total * 2 / 3 ? '中盤' : '後半'
}

export function observeWebsite($: CheerioAPI, stylesheet: string, blockRoles: string[]): DesignObservation[] {
  const inline = $('[style]').slice(0, 160).toArray().map(node => `x{${$(node).attr('style') ?? ''}}`).join('\n')
  const styles = stylesheet + '\n' + $('style').slice(0, 20).text() + '\n' + inline
  const parsed = readDeclarations(styles)
  const entries = parsed.entries
  const values = (matches: RegExp) => entries.filter(entry => matches.test(entry.name)).map(entry => entry.value)
  const colors = parsed.colors
  const declaredColors = tally(colors).slice(0, 5).map(([token, count]) => `${token} ${Math.round(count * 100 / colors.length)}%`)
  const sizes = firstDistinct(entries.filter(entry =>
    /^(font-size|line-height|letter-spacing|writing-mode|text-orientation|text-align|line-break|font-feature-settings)$/.test(entry.name),
  ).map(entry => `${entry.name}: ${entry.value}`), 7)
    .filter(value => !/url\(|[<>{}]/i.test(value)).map(value => shorten(value, 38))
  const familyGroups = firstDistinct(values(/^font-family$/), 5)
    .filter(value => !/url\(|[<>{}]/i.test(value)).map(value => value.split(',').slice(0, 2).map(family => shorten(family.replace(/["']/g, ''), 32)).join(' / '))
  const spacing = entries.filter(entry => /^(?:(?:margin|padding)(?:-[\w-]+)?|(?:row-|column-)?gap)$/.test(entry.name))
    .map(entry => entry.value).filter(value => !/url\(|[<>{}]/i.test(value))
  const commonSpacing = tally(spacing).slice(0, 5).map(([value, count]) => `${shorten(value, 32)}×${count}`)
  const frameCount = $('section,article').length
  const headingCount = $('h1,h2,h3').length
  const imageCount = $('img').length
  const sections = $('section,article,main,header,footer').slice(0, 100).toArray()
  const ctaSelector = 'button,a[role="button"],a[class*="cta" i],a[class*="button" i],a[href*="/cart" i],a[href*="/checkout" i]'
  const ctas = $(ctaSelector).slice(0, 100).toArray()
  const sequence = $('h1,h2,img,' + ctaSelector).slice(0, 12).toArray().map(node =>
    $(node).is('h1,h2') ? '見出し' : $(node).is('img') ? '画像' : '行動候補',
  )
  const salesLinks = ctas.filter(node => /(?:cart|checkout|buy|shop|purchase|購入|カート|予約|注文)/i.test(
    ($(node).attr('href') ?? '') + ' ' + ($(node).attr('aria-label') ?? '') + ' ' + $(node).text().slice(0, 100),
  )).length
  const anchors = ctas.filter(node => $(node).attr('href')?.startsWith('#')).length
  const ctaPositions = firstDistinct(ctas.flatMap(node => {
    const block = $(node).closest('section,article,main,header,footer')[0]
    const index = block ? sections.findIndex(section => section === block) : -1
    return index >= 0 ? [positionName(index, sections.length)] : []
  }), 3)
  const positionValues = firstDistinct(values(/^(object-position|background-position)$/), 5).filter(value => !/url\(|[<>{}]/i.test(value))
  const shadowCount = values(/^(box-shadow|text-shadow)$/).filter(value => value !== 'none').length
  const backImages = values(/^background(?:-image)?$/)
  const gradientCount = backImages.filter(value => /gradient\(/i.test(value)).length
  const backdropCount = backImages.filter(value => /url\(/i.test(value)).length
  const photoDimensions = $('img[width][height]').slice(0, 100).toArray()
    .map(node => [Number($(node).attr('width')), Number($(node).attr('height'))])
    .filter(([width, height]) => Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)
  const layout = values(/^(display|grid-template-columns|flex-direction)$/)
  const transitionCount = values(/^(animation|transition)(?:-|$)/).filter(value => value !== 'none').length
  const repeat = commonSpacing.length ? `繰り返し指定の多い余白は ${commonSpacing.slice(0, 3).join('、')}。` : ''
  const row = (aspect: DesignAspect, status: DesignObservation['status'], detail: string): DesignObservation =>
    ({ aspect, status, detail: shorten(detail, 420) })

  return [
    row('architecture', 'observed', `構造上の区切り ${frameCount} 件、見出し ${headingCount} 件。出現順 ${blockRoles.slice(0, 12).join(' → ') || 'なし'}。`),
    row('gaze', sequence.length ? 'inferred' : 'unverified', sequence.length
      ? `先頭のDOM順は ${sequence.join(' → ')}。視線の候補で、実際の表示順・注視は未計測。` : '視線の順序を推測できる見出しや画像が見つかりませんでした。'),
    row('palette', colors.length ? 'observed' : 'unverified', colors.length
      ? `CSSで直接指定された色の出現比率（上位、画面面積とは異なる） ${declaredColors.join('、')}。` : '取得したCSSに集計可能な色の直接指定がありません。'),
    row('typesetting', sizes.length ? 'observed' : 'unverified', sizes.length
      ? `取得CSSのサイズ、行間、字間、縦横組みなどの宣言値 ${sizes.join('、')}。` : '取得したCSSに字組みの宣言が見つかりませんでした。'),
    row('font-pairing', familyGroups.length ? 'observed' : 'unverified', familyGroups.length
      ? `取得CSSの書体スタック ${familyGroups.join(' ｜ ')}。実際の描画フォントは未確認。` : '書体の組み合わせを取得できませんでした。'),
    row('density', spacing.length ? 'observed' : 'unverified', spacing.length
      ? `余白・間隔宣言 ${spacing.length} 件と主な値 ${commonSpacing.join('、')}。見出し ${headingCount} 件、画像 ${imageCount} 件。` : '余白・間隔を計測できる直接宣言がありません。'),
    row('composition', photoDimensions.length ? 'observed' : 'unverified', photoDimensions.length
      ? `宣言寸法から横長 ${photoDimensions.filter(([w, h]) => w / h > 1.2).length}、縦長 ${photoDimensions.filter(([w, h]) => h / w > 1.2).length}、その他 ${photoDimensions.filter(([w, h]) => w / h <= 1.2 && h / w <= 1.2).length}。写真内の構図は画像分析が必要。`
      : '写真の寸法や写真内の構図を取得できませんでした。'),
    row('placement', positionValues.length || imageCount ? 'inferred' : 'unverified', positionValues.length || imageCount
      ? `画像 ${imageCount} 件、画像位置のCSS指定 ${positionValues.map(value => shorten(value, 35)).join('、') || 'なし'}、格子・列指定候補 ${layout.filter(value => /grid|column/.test(value)).length} 件。商品そのものの位置は未確認。`
      : '商品配置を推測できる画像や位置宣言がありません。'),
    row('texture', gradientCount || backdropCount ? 'observed' : 'unverified', gradientCount || backdropCount
      ? `背景のグラデーション宣言 ${gradientCount} 件、背景画像宣言 ${backdropCount} 件。素材の質感は未確認。`
      : '取得したCSSに背景画像やグラデーションは見つかりませんでした。'),
    row('lighting', shadowCount ? 'observed' : 'unverified', shadowCount
      ? `CSSでの影の宣言 ${shadowCount} 件。撮影照明と写真内の影は未確認。` : '光源と写真内の影は未確認です。'),
    row('continuity', repeat ? 'inferred' : 'unverified', repeat
      ? `${repeat}余白値の反復は節同士を結ぶ候補ですが、実表示の連続性は要確認。` : '節をまたぐ余白や背景の連続性は未確認です。'),
    row('conversion', ctas.length ? 'inferred' : 'unverified', ctas.length
      ? `行動候補 ${ctas.length} 件（購入・予約の語句候補 ${salesLinks}、ページ内誘導 ${anchors}）、位置候補 ${ctaPositions.join('・') || '不明'}。遷移完了は未検証。`
      : '購入・予約の行動候補を構造から確認できませんでした。'),
    row('motion', transitionCount || parsed.keyframes || parsed.motionPreference ? 'observed' : 'unverified',
      `取得CSSの動き指定 ${transitionCount} 件、キーフレーム ${parsed.keyframes} 件、動きを減らす設定の分岐 ${parsed.motionPreference ? 'あり' : '検出なし'}。実行時のJS演出は未確認。`),
  ]
}
