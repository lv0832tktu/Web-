import { z } from 'zod'
import { contrastRatio, readableOn } from '../colors'
import type { Project } from '../contracts'
import { proposalResultSchema, type Proposal, type ProposalLayout, type ProposalResult, type Sector } from './planner-schema'
import index from './planner-recipe-index.json'
import sectorData from './planner-sectors.json'

type Genre = Proposal['recipes'][number]['genre']
const recipeGroupSchema = z.tuple([z.number(), z.number(), z.number(), z.array(z.tuple([z.string(), z.number(), z.string()]))])
const groups: Partial<Record<string, z.infer<typeof recipeGroupSchema>>> = z.record(z.string(), recipeGroupSchema).parse(index.groups)
const layouts: ProposalLayout[] = ['spread', 'column', 'frame', 'inset', 'rail']
type Layout = Pick<Proposal, 'name' | 'rhythm' | 'imageTreatment' | 'motion' | 'headingScale'>
  & { principle: string; lens: string; acceptsPortrait: boolean }
const approaches: Record<ProposalLayout, Layout> = {
  spread: {
    name: '見開き編集', rhythm: 'expansive', imageTreatment: 'inset', motion: 'reveal', headingScale: 136,
    principle: '写真の重心と対向する余白に見出しを置き、紙面のように情報の強弱を付ける。',
    lens: '非対称の見開きを使い、導入の写真と次節の説明の間に呼吸を作る。',
    acceptsPortrait: true,
  },
  column: {
    name: '一列の語り', rhythm: 'quiet', imageTreatment: 'border', motion: 'none', headingScale: 112,
    principle: '本文幅を揃え、節の密度に応じた区切りで長文と購入情報をつなぐ。',
    lens: '一列に視線を集め、各節がひとつの問いに答える流れを作る。',
    acceptsPortrait: true,
  },
  frame: {
    name: '大判の写真面', rhythm: 'expansive', imageTreatment: 'full', motion: 'image', headingScale: 128,
    principle: '大判の写真が語れる範囲を広く取り、文字が重なる箇所を限定する。',
    lens: '写真を主景にして、短い導入と静かな本文の面を交互に置く。',
    acceptsPortrait: false,
  },
  inset: {
    name: '余白の額装', rhythm: 'quiet', imageTreatment: 'inset', motion: 'reveal', headingScale: 120,
    principle: '余白と細い罫線で視点を絞り、素材やパッケージの輪郭を明瞭にする。',
    lens: '画面の中に余白を持つ額装を作り、写真と読み進める順を分ける。',
    acceptsPortrait: true,
  },
  rail: {
    name: '情報の二軸', rhythm: 'modular', imageTreatment: 'border', motion: 'none', headingScale: 104,
    principle: '画像と説明を安定した別軸に揃え、比較項目と行動の位置を明快にする。',
    lens: '説明と視覚資料を別の軸に置き、仕様や比較を拾い読みしやすくする。',
    acceptsPortrait: false,
  },
}

function hash(text: string) {
  let result = 2166136261
  for (const char of text) result = Math.imul(result ^ char.codePointAt(0)!, 16777619) >>> 0
  return result
}

function hsl(hue: number, saturation: number, lightness: number) {
  const h = ((hue % 360) + 360) % 360
  const s = Math.min(100, Math.max(0, saturation)) / 100
  const l = Math.min(100, Math.max(0, lightness)) / 100
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16).padStart(2, '0')
  }
  return '#' + [0, 8, 4].map(channel).join('')
}

function safePalette(colors: number[], seed: number, layout: ProposalLayout, brief: string): Proposal['palette'] {
  const i = layouts.indexOf(layout)
  const [h, s, l] = colors
  const cold = /寒色|冷色|クールトーン/.test(brief)
  const warm = /暖色|ウォームトーン|暖かい色/.test(brief)
  const green = /オリーブ色|緑系|グリーン系/.test(brief)
  const hue = (green ? 105 : cold ? 214 : warm ? 32 : h) + ((seed >>> 8) % 29 - 14) + [0, 18, -16, 31, -29][i]
  const dark = layout === 'frame' && /暗色|ダーク|黒|夜|シネマ/.test(brief)
  const background = dark ? hsl(hue, 13, 10) : hsl(hue, s, l)
  const surface = dark ? hsl(hue + 8, 14, 15) : hsl(hue + 8, s + 4, l - 5)
  const text = dark ? '#f4f1eb' : '#202123'
  const primary = hsl(hue, s + 10, dark ? 69 : 33)
  const accentOffset = green ? -12 : warm ? -8 : [40, 16, 29, -24, 50][i]
  const accent = hsl(hue + accentOffset, s + 25, dark ? 71 : 39)
  return { background, surface, text, primary, accent, onPrimary: readableOn(primary), onAccent: readableOn(accent) }
}

function inferSector(project: Project): Sector {
  const info = project.research
  const identity = [project.name, info?.productName].filter(Boolean).join(' ')
  const notes = info?.notes ?? ''
  const matches = sectorData.map((sector, index) => {
    const pattern = new RegExp(sector.match, 'i')
    return { sector: sector.id as Sector, score: (pattern.test(identity) ? 3 : 0) + (pattern.test(notes) ? 1 : 0), index }
  }).sort((a, b) => b.score - a.score || a.index - b.index)
  return matches[0].score ? matches[0].sector : project.type === 'brand' ? 'corporate' : 'creative'
}

function matchingGroup(sector: Sector, genre: Genre, layout: ProposalLayout) {
  const nearby = [layout, ...layouts.filter(candidate => candidate !== layout)]
  for (const studyLayout of nearby) {
    const group = groups[`${sector}/${genre}/${studyLayout}`] ?? groups[`*/${genre}/${studyLayout}`]
    if (group?.[0]) return { group, studyLayout }
  }
  return undefined
}

function recipeEvidence(sector: Sector, project: Project, layout: ProposalLayout, seed: number) {
  const genres: Genre[] = project.type === 'sales'
    ? ['lp', 'website', 'banner-sns', 'uiux'] : ['website', 'lp', 'uiux', 'banner-sns']
  const recipes = genres.flatMap((genre, i) => {
    const match = matchingGroup(sector, genre, layout)
    const styles = match?.group[3]
    if (!match || !styles?.length) return []
    const [style, , id] = styles[((seed >>> (i * 4)) + i) % styles.length]
    return [{ id, genre, style, principle: approaches[match.studyLayout].principle }]
  })
  const sampleSize = genres.reduce((sum, genre) => sum + (groups[`${sector}/${genre}/${layout}`]?.[0] ?? 0), 0)
  const group = matchingGroup(sector, genres[0], layout)?.group
  return { recipes, sampleSize, serifShare: group ? group[1] / group[0] : .5 }
}

function applyScores(input: {
  sectorRank: number; sampleSize: number; layout: ProposalLayout; portrait: boolean; ownsImage: boolean
  hasAction: boolean; vertical: boolean; palette: Proposal['palette']; referenceCount: number
  wantsVertical: boolean; canUseLandscape: boolean; observedConversion: boolean
}): Proposal['scores'] {
  const value = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
  const palette = input.palette
  const contrast = Math.min(contrastRatio(palette.text, palette.background), contrastRatio(palette.text, palette.surface),
    contrastRatio(palette.onPrimary, palette.primary), contrastRatio(palette.onAccent, palette.accent))
  const intact = approaches[input.layout].acceptsPortrait || !input.portrait
  return {
    fit: value(90 - 7 * input.sectorRank + Math.min(8, Math.log2(1 + input.sampleSize)) - (intact ? 0 : 12) +
      (input.wantsVertical ? (input.vertical ? 9 : -4) : 0) + (input.canUseLandscape && input.layout === 'frame' ? 6 : 0)),
    originality: value((input.layout === 'column' || input.layout === 'rail' ? 72 : 84) +
      (input.ownsImage ? 6 : 0) + Math.min(4, input.referenceCount) + (input.vertical ? 4 : 0)),
    legibility: value(82 + Math.min(13, (contrast - 4.5) * 4) + (input.layout === 'column' ? 4 : 0) - (input.vertical ? 6 : 0)),
    persuasion: value((input.hasAction ? 84 : 65) + (intact ? 5 : -4) +
      (input.layout === 'rail' || input.layout === 'column' ? 5 : 0) +
      (input.observedConversion && (input.layout === 'rail' || input.layout === 'inset') ? 3 : 0)),
  }
}

function roleTrace(project: Project, proposal: Omit<Proposal, 'roles'>, sector: Sector, sourceCount: number): Proposal['roles'] {
  const published = project.research?.facts.filter(fact => fact.status !== 'needs-confirmation').length ?? 0
  const pending = project.research?.facts.filter(fact => fact.status === 'needs-confirmation').length ?? 0
  const assets = Object.values(project.assets).filter(asset => asset.purpose !== 'reference')
  const licensed = assets.filter(asset => asset.license.trim()).length
  const labels = sectorData.find(entry => entry.id === sector)!
  return [
    { role: 'orchestrator', state: 'ready', summary: '調査 → 比較 → ブラウザー評価 → 人の承認の順で進める。' },
    { role: 'requirements', state: 'ready', summary: `${labels.label}・${project.type === 'sales' ? '販売LP' : 'ブランドサイト'}の案件として構成を比較。` },
    { role: 'design-research', state: 'ready', summary: `参照 ${sourceCount} 件、レシピ指標 ${proposal.recipes.length} 分野。構図・情報順序の原則を抽出。` },
    { role: 'creative-director', state: 'ready', summary: `${proposal.name}。商品起点の配色と写真の位置、${proposal.typography === 'serif' ? '明朝中心' : proposal.typography === 'mixed' ? '明朝とゴシック' : 'ゴシック中心'}の書体構成を指定。` },
    { role: 'ui-ux', state: 'ready', summary: labels.appeal + '。CTAは目的に必要な位置に絞る。' },
    { role: 'copy-seo', state: pending ? 'needs-review' : 'ready', summary: `掲載候補 ${published} 項目、要確認 ${pending} 項目。確認済み原稿の構造を継承。` },
    { role: 'visual-assets', state: assets.length && assets.length === licensed ? 'ready' : 'needs-review', summary: `使用候補素材 ${assets.length} 点（利用条件メモあり ${licensed} 点）。${proposal.imagePlacement === 'full' ? '大判' : proposal.imagePlacement === 'left' ? '左寄り' : '右寄り'}の収まりとトリミングを確認。` },
    { role: 'motion-designer', state: 'ready', summary: proposal.motion === 'none' ? '静止画で意図を伝える。' : '見出し・写真の視線誘導に限定。動き軽減時にも全情報を表示。' },
    { role: 'frontend', state: 'ready', summary: `レイアウト ${proposal.layout}、見出し ${proposal.headingScale}% の実装トークンを出力。` },
    { role: 'responsive', state: 'needs-review', summary: '375 pxと1440 pxで情報順序、改行、写真クロップを確認する。' },
    { role: 'quality-assurance', state: 'needs-review', summary: 'レイアウト採用後に横はみ出し、可読性、CTA、アクセシビリティを検証する。' },
    { role: 'design-review', state: 'needs-review', summary: 'スクリーンショットを比較し、ブランド適合、独自性、読みやすさを人が承認する。' },
    { role: 'delivery', state: 'needs-review', summary: '承認後に書き出し、素材台帳と目視確認の範囲を引き継ぐ。' },
  ]
}

export function designProposals(project: Project, sector = inferSector(project)): ProposalResult {
  const profile = sectorData.find(item => item.id === sector)!
  const info = project.research
  const brief = info?.notes ?? ''
  const sourceCount = (info?.references.length ?? 0) + (info?.referenceImages?.length ?? 0)
  const product = info?.productName || project.name
  const seed = hash([product, project.name, sector, brief].join('|'))
  const designObservations = [
    ...(info?.references.flatMap(reference => reference.design ?? []) ?? []),
    ...(info?.referenceImages?.flatMap(image => image.design ?? []) ?? []),
  ].filter(observation => observation.status !== 'unverified')
  const observedConversion = designObservations.some(item => item.aspect === 'conversion')
  const densityEvidence = designObservations.some(item => item.aspect === 'density')
  const continuityEvidence = designObservations.some(item => item.aspect === 'continuity')
  const hasMotionEvidence = designObservations.some(item => item.aspect === 'motion')
  const photoPlacements = info?.referenceImages?.flatMap(image =>
    image.design?.filter(item => item.aspect === 'placement' && item.status === 'inferred').map(item => item.detail) ?? []) ?? []
  const leftFocus = photoPlacements.filter(detail => /^左/.test(detail)).length
  const rightFocus = photoPlacements.filter(detail => /^右/.test(detail)).length
  const observedSide: Proposal['imagePlacement'] | undefined =
    leftFocus > rightFocus ? 'left' : rightFocus > leftFocus ? 'right' : undefined
  const hero = Object.values(project.sections).find(section => section.type === 'Hero' && !section.hidden)
  const eligibleAssets = Object.values(project.assets).filter(asset => asset.purpose !== 'reference')
  const suppliedHero = eligibleAssets.find(asset => asset.id === hero?.assetId) ??
    eligibleAssets.find(asset => asset.purpose === 'Hero' || asset.purpose === 'product')
  const portrait = !!suppliedHero && suppliedHero.height > 1.2 * suppliedHero.width
  const ownsImage = eligibleAssets.length > 0
  const proof = info?.facts.find(fact => fact.status !== 'needs-confirmation' &&
    (fact.field === 'ingredients' || fact.field === 'features' || fact.field === 'brand'))
  const hasAction = Object.values(project.sections).some(section => section.cta && !section.hidden && section.href) ||
    !!info?.facts.some(fact => fact.field === 'purchase' && fact.status !== 'needs-confirmation')
  const quiet = /動き不要|静止|動かさない|モーション(?:なし|不要)|reduced.motion/i.test(brief)
  const noVertical = /縦(?:書き|組み)(?:は)?(?:不要|なし|禁止)|横組みのみ/.test(brief)
  const explicitVertical = !noVertical && /縦書き|縦組み/.test(brief)
  const sourceLandscape = info?.referenceImages?.some(image => image.width >= 1.35 * image.height) ?? false
  const referenceTypesetting = info?.references.some(reference =>
    reference.typography.some(value => /serif|mincho|明朝/i.test(value))) ?? false
  const canUseLandscape = !portrait && (sourceLandscape ||
    !!suppliedHero && suppliedHero.width >= 1.35 * suppliedHero.height)
  const proposals = profile.layouts.map((key, sectorRank) => {
    const layout = key as ProposalLayout
    const approach = approaches[layout]
    const evidence = recipeEvidence(sector, project, layout, seed)
    const tilt = ((seed >>> (sectorRank + 5)) % 9) - 4
    const vertical = !noVertical && (layout === 'spread' || layout === 'inset') &&
      (explicitVertical || (sector === 'luxury-cosmetics' || sector === 'restaurant' || sector === 'fashion') && (seed + sectorRank) % 3 === 0)
    const typography: Proposal['typography'] = vertical ? 'serif' : layout === 'rail' ? 'sans' : layout === 'spread' && referenceTypesetting
      ? 'mixed' : evidence.serifShare > .65 && profile.typography !== 'sans' && layout === 'inset'
        ? 'serif' : profile.typography as Proposal['typography']
    const palette = safePalette(profile.colors, seed, layout, brief)
    const motion: Proposal['motion'] = quiet ? 'none' : hasMotionEvidence && layout === 'inset'
      ? 'image' : !ownsImage && approach.motion === 'image' ? 'reveal' : approach.motion
    const rhythm: Proposal['rhythm'] = densityEvidence && continuityEvidence && layout === 'inset' ? 'modular' : approach.rhythm
    const imagePlacement: Proposal['imagePlacement'] = layout === 'frame' && !portrait ? 'full'
      : layout === 'spread' && observedSide ? observedSide : (seed + sectorRank) % 2 ? 'left' : 'right'
    const concept = `${product}の${profile.motif}を中心に、${approach.lens}${profile.appeal}。 `.trim()
    const choice: Omit<Proposal, 'roles'> = {
      id: `design-${seed.toString(36)}-${layout}`,
      name: approach.name,
      concept: proof
        ? `${concept} 確認済みの${proof.field === 'ingredients' ? '素材・成分' : proof.field === 'features' ? '特長' : 'ブランド説明'}「${proof.value.replace(/\s+/g, ' ').slice(0, 70)}」を説明に生かす。`
        : concept,
      layout,
      typography,
      writing: vertical ? 'vertical' : 'horizontal',
      headingScale: approach.headingScale + tilt,
      palette,
      rhythm,
      imageTreatment: portrait && layout === 'frame' ? 'inset' : approach.imageTreatment,
      imagePlacement,
      motion,
      scores: applyScores({
        sectorRank, sampleSize: evidence.sampleSize, layout, portrait, ownsImage, hasAction,
        vertical, palette, referenceCount: sourceCount, wantsVertical: explicitVertical,
        canUseLandscape, observedConversion,
      }),
      rationale: [
        `ブランド適合: ${profile.appeal}。同業種・近接用途のレシピ候補 ${evidence.sampleSize} 件。`,
        `独自性: ${approach.principle} 背景とアクセントは商品名と案件文から再構成。`,
        `視認性: ${vertical ? '短い見出しは縦組み、本文とボタンは横組み。狭幅では左右に分けて配置する。' : '本文は横組み。背景と文字のコントラストを計算。'}`,
        `訴求力: ${hasAction ? '既存の行動先へ商品情報をつなぐ。' : '公開前に購入先・予約先・問い合わせ先を確認する。'}`,
        ...(canUseLandscape ? ['使用候補または参照に横長画像。構図の適性に反映。'] : []),
        ...(observedConversion ? ['参考ページの導線要素を、既存の行動先と情報順序の検討に反映。'] : []),
        ...(densityEvidence || continuityEvidence || hasMotionEvidence ? [`参考サイトの観察から${densityEvidence || continuityEvidence ? '見出し間の疎密と節をつなぐ共通余白' : ''}${(densityEvidence || continuityEvidence) && hasMotionEvidence ? '、' : ''}${hasMotionEvidence ? '静止情報を残す限定的な動き' : ''}を検討。`] : []),
        ...(observedSide ? ['参照写真の明暗境界の偏りを手掛かりに、写真と読み出しの余白を分離する。'] : []),
      ],
      recipes: evidence.recipes,
    }
    return { ...choice, roles: roleTrace(project, choice, sector, sourceCount) }
  })
  const order = (proposal: Proposal) => proposal.scores.fit * .37 + proposal.scores.originality * .24 +
    proposal.scores.legibility * .22 + proposal.scores.persuasion * .17
  const selected = proposals.sort((a, b) => order(b) - order(a) || a.id.localeCompare(b.id)).slice(0, 3)
  return proposalResultSchema.parse({ sector, totalRecipes: index.count, proposals: selected, recommendedId: selected[0].id })
}
