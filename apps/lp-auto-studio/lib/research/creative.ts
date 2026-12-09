import { sectionTypes, type Project, type SectionType } from '../contracts'
import { newSection } from '../library'
import { readableOn } from '../colors'
import type { Creative, Research } from './schema'

const profiles = {
  editorial: { tone: '静かで余韻のある編集調', palette: ['#f5f0e8', '#e8dfd3', '#623d31'], typography: 'serif',
    framing: '商品を三分割の外側に置き、反対側に呼吸できる余白を確保する。', lighting: '窓からの斜光と柔らかい影、自然な素材の奥行き。',
    layout: ['Hero', 'BrandStory', 'EditorialImageText', 'ProductDetails', 'CTA'] },
  botanical: { tone: '自然で手触りのある語り口', palette: ['#f3f2e7', '#e4ecdb', '#36553a'], typography: 'serif',
    framing: '背景に有機的な層を作り、商品を前景の明瞭な面に置く。', lighting: '拡散した昼光、葉の影、素材のマクロ描写。',
    layout: ['Hero', 'IngredientFeature', 'Benefits', 'HowToUse', 'CTA'] },
  precision: { tone: '端的で読み解きやすい説明調', palette: ['#f3f6f8', '#e0e9ee', '#20465c'], typography: 'sans',
    framing: '正対に近い構図と整列した面で、輪郭とディテールを見せる。', lighting: '均一なスタジオ光と輪郭を描くエッジライト。',
    layout: ['Hero', 'ProductDetails', 'Benefits', 'Comparison', 'CTA'] },
  commerce: { tone: '明快で温度のある会話調', palette: ['#fbf1e9', '#f0e0d3', '#733f2d'], typography: 'sans',
    framing: '斜めの視線誘導と大胆な寄りで、使用場面と商品を交互に見せる。', lighting: '暖色の方向光と、軽いコントラストの背景。',
    layout: ['Hero', 'Benefits', 'Lifestyle', 'HowToUse', 'Offer', 'CTA'] },
} as const


function tint(hex: string, bias: [number, number, number], amount: number) {
  return '#' + [1, 3, 5].map((offset, index) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16)
    return Math.max(0, Math.min(255, channel + Math.round(bias[index] * amount))).toString(16).padStart(2, '0')
  }).join('')
}

export function propose(research: Research, type: Project['type']): Creative {
  const product = research.facts.find(fact => fact.field === 'name' && fact.status !== 'needs-confirmation')?.value || research.productName || '商品'
  const source = research.facts.filter(fact => ['description', 'features'].includes(fact.field) && fact.status !== 'needs-confirmation').map(fact => fact.value).join(' ')
  const context = `${product} ${source} ${research.notes}`
  const direction = /素材|オーガニック|ハーブ|茶|植物|botanical/i.test(context) ? 'botanical'
    : /精密|テック|機能|電子|測定|software/i.test(context) ? 'precision'
    : /お得|セット|ギフト|定期|限定/i.test(context) ? 'commerce' : 'editorial'
  const profile = profiles[direction]
  let seed = 0
  for (const letter of product) seed = (Math.imul(seed, 31) + letter.codePointAt(0)!) >>> 0
  const bias: [number, number, number] = [
    ((seed >>> 2) % 17) - 8, ((seed >>> 10) % 15) - 7, ((seed >>> 18) % 19) - 9,
  ]
  const palette = profile.palette.map((color, index) => tint(color, bias, index === 2 ? 2 : .6))
  const typography = /幾何|モダン|ゴシック|sans-serif/i.test(research.notes) ? 'sans'
    : /明朝|書籍|文芸|セリフ体/i.test(research.notes) ? 'serif' : profile.typography
  const darkReferences = research.referenceImages?.filter(image => image.brightness < 82).length ?? 0
  const composition = ['左寄せの余白と右奥の視点', '右寄せの余白と左前からの視点', '低い視点からの中央配置'][seed % 3]
  const alternate = (seed >>> 4) % 2 ? [...profile.layout.slice(1, -1)].reverse() : profile.layout.slice(1, -1)
  const photoLed = !!research.referenceImages?.some(image => image.width > image.height * 1.3) || research.references.some(reference => reference.media.images >= 6 && reference.media.landscape > reference.media.portrait)
  const structuredReference = research.references.some(reference => reference.blocks.includes('details') || reference.blocks.some(block => block.endsWith('/ faq')))
  const visual = photoLed && !alternate.includes('Lifestyle') && !alternate.includes('EditorialImageText') ? ['EditorialImageText'] : []
  const outline = ['Header', 'Hero', ...alternate, ...visual, ...(type === 'sales' || structuredReference ? ['FAQ'] : []), 'CTA', 'Footer']
  return {
    direction, tone: profile.tone, audience: `${product}の用途や選び方を比較している人`.slice(0, 500),
    positioning: `${product}の固有の形と使用場面を、確認できた商品情報を軸に伝える。`.slice(0, 500),
    artDirection: `${product}。 ${composition}。 ${profile.framing} ${research.notes}`.slice(0, 1000),
    photography: darkReferences ? profile.lighting + ' 参考画像の低い明度を踏まえ、陰影を深くする。ラベルの視認性は別照明で確保する。' : profile.lighting,
    rhythm: photoLed ? '主要な転換点を写真でつなぎ、商品理解のブロックは余白と文字組みで引き締める。' : '導入 → 商品理解 → 利用イメージ → 行動。情報量に合わせて全幅と分割を交互に組み合わせる。',
    motion: '初期案は静止画。必要な箇所だけ軽い動きを検討する。',
    palette, typography, outline, approvedAt: null,
  }
}

export function applyCreative(project: Project, creative: Creative): Project {
  if (!creative.approvedAt) return project
  const pool = project.order.map(id => project.sections[id])
  const arranged = creative.outline.filter((type): type is SectionType => sectionTypes.some(candidate => candidate === type)).map((type, position) => {
    const existing = pool.findIndex(section => section.type === type)
    const section = existing >= 0 ? pool.splice(existing, 1)[0] : newSection(type)
    const index = position
    if (['Hero', 'BrandStory', 'IngredientFeature', 'Lifestyle', 'EditorialImageText'].includes(type)) {
      const asset = section.assetId ? project.assets[section.assetId] : Object.values(project.assets).find(item =>
        item.purpose === section.type || section.type === 'Hero' && item.purpose === 'product')
      const wide = !asset || asset.width / asset.height >= 1.28
      const variant: import('../contracts').Section['variant'] = section.type === 'Hero' && wide && creative.artDirection.includes('中央配置') ? 'feature'
        : creative.artDirection.includes('右寄せ') ? 'reverse' : index % 3 === 0 ? 'center' : index % 2 ? 'split' : 'reverse'
      return { ...section, variant,
        spacing: index % 2 ? 'airy' as const : 'normal' as const,
        tone: index % 2 ? 'base' as const : 'surface' as const }
    }
    if (type === 'CTA' && !section.heading && !section.body && !section.cta) {
      return { ...section, tone: 'primary' as const, spacing: 'compact' as const }
    }
    return section
  })
  // Preserve unplanned content and anchors before the closing action when the outline includes the existing navigation.
  const end = arranged.at(-1)?.type === 'Footer' ? arranged.pop() : undefined
  const closingAction = arranged.findLastIndex(section => section.type === 'CTA')
  const unplannedNavigation = pool.some(section => section.type === 'Header' || section.type === 'Footer')
  arranged.splice(closingAction < 0 || unplannedNavigation ? arranged.length : closingAction, 0, ...pool)
  const sections = end ? [...arranged, end] : arranged
  if (sections.length > 100) return project
  return {
    ...project, order: sections.map(section => section.id),
    sections: Object.fromEntries(sections.map(section => [section.id, section])),
    theme: { ...project.theme, background: creative.palette[0], surface: creative.palette[1],
      primary: creative.palette[2], onPrimary: readableOn(creative.palette[2]), accent: creative.palette[2], typography: creative.typography },
  }
}
