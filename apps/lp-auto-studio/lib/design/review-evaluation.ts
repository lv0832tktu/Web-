import type { Project } from '../contracts'
import { contrastRatio, readableOn } from '../colors'
import type { ReviewFinding, ReviewResult, ReviewSuggestion } from './review-schema'

type Geometry = { width: number; height: number; x: number; y: number }
type TextMetric = Geometry & {
  fontSize: number
  lineHeight: number | null
  clipped: boolean
  characters: number
  color: string | null
  background: string | null
}
type ImageMetric = Geometry & { naturalWidth: number; naturalHeight: number; fit: string }
export type BlockMetric = {
  id: string
  type: string
  variant: string
  height: number
  padding: number
  heading: TextMetric | null
  body: TextMetric | null
  image: ImageMetric | null
  cta: Geometry | null
}
export type ViewportMetrics = {
  viewport: number
  viewportHeight: number
  overflow: boolean
  blocks: BlockMetric[]
  screenshot: ReviewResult['coverage']['desktop']
}
const points = (deduction: number) => Math.max(0, 100 - deduction)

export function evaluateVisuals(project: Project, snapshots: ViewportMetrics[]) {
  const findings: ReviewFinding[] = []
  const bySection = new Map<string, ReviewSuggestion>()
  const penalties = { hierarchy: 0, spacing: 0, readability: 0, crop: 0 }
  for (const shot of snapshots) {
    const localPenalties = { hierarchy: 0, spacing: 0, readability: 0, crop: 0 }
    function add(dimension: keyof typeof penalties, code: string, message: string, penalty: number,
      block?: BlockMetric, suggestion?: Partial<ReviewSuggestion>) {
      localPenalties[dimension] += penalty
      findings.push({ code, dimension, message, viewport: shot.viewport, sectionId: block?.id })
      if (block && suggestion) {
        const earlier = bySection.get(block.id)
        // Mobile measurements are evaluated first by the caller. Keep its numeric adjustment
        // if two viewports recommend conflicting values for the same editable field.
        bySection.set(block.id, { sectionId: block.id, ...suggestion, ...earlier })
      }
    }

    const content = shot.blocks.filter(block => block.type !== 'Header' && block.type !== 'Footer')
    const hero = content.find(block => block.type === 'Hero') ?? content[0]
    const narrow = shot.viewport <= 500
    if (shot.overflow) add('readability', 'horizontal-overflow', '横方向にはみ出しています。固定幅や長い文字列を確認してください。', 22)
    if (hero && !hero.heading) add('hierarchy', 'missing-lead-heading', '最初の主要セクションに見出しが見つかりません。商品と主旨が最初に伝わる見出しを確認してください。', 18, hero)
    if (hero?.heading && hero.heading.y > shot.viewportHeight * .72) {
      const art = project.sections[hero.id]?.art
      const textFirst = art && hero.image && hero.image.y < hero.heading.y ? { ...art, layout: 'column' as const } : undefined
      add('hierarchy', 'lead-heading-low', '見出しが最初の画面の下部にあります。画像との並びや上部余白を見直してください。', 12, hero,
        { spacing: 'compact', ...(textFirst ? { art: textFirst } : {}) })
    }
    if (project.type === 'sales') {
      const entryCta = content.find(block => block.cta)
      if (!entryCta) add('hierarchy', 'missing-cta', '購入・問い合わせへの明示的な案内がありません。', 18)
      else if (entryCta.cta && entryCta.cta.y > shot.viewportHeight * 1.75) {
        add('hierarchy', 'cta-below-fold', '最初の行動案内までの距離が長めです。冒頭から購入・問い合わせ情報へ移れるか確認してください。', 10, entryCta)
      }
    }

    const rhythms = content.map(block => `${block.variant}:${Math.round(block.padding / 8)}`)
    if (rhythms.length >= 4 && new Set(rhythms).size === 1) {
      add('spacing', 'uniform-rhythm', '4節以上で配置と余白の周期が同じです。強調したい節と説明をまとめる節で密度を変えてください。', 16,
        content[1], { spacing: 'compact' })
    }
    for (const block of content) {
      const section = project.sections[block.id]
      if (!section) continue
      const { heading, body, image } = block
      if (heading?.clipped || body?.clipped) {
        add('readability', 'clipped-copy', '文字がコンテナ内で切れる可能性があります。固定寸法、改行、重なりを確認してください。', 14,
          block, heading?.clipped && (section.headlineScale ?? 100) > 80
            ? { headlineScale: Math.max(80, (section.headlineScale ?? 100) - 12) } : undefined)
      }
      if (heading && heading.fontSize < (narrow ? 24 : 30)) {
        add('hierarchy', 'heading-scale', '見出しが小さく、本文との階層差が弱い可能性があります。', 5,
          block, (section.headlineScale ?? 100) < 145 ? { headlineScale: Math.min(145, (section.headlineScale ?? 100) + 10) } : undefined)
      }
      if (narrow && heading && heading.height > shot.viewportHeight * .39) {
        add('readability', 'mobile-heading-height', 'モバイルで見出しだけが画面の大きな範囲を占めています。改行や文字サイズを確認してください。', 9,
          block, (section.headlineScale ?? 100) > 80 ? { headlineScale: Math.max(80, (section.headlineScale ?? 100) - 10) } : undefined)
      }
      if (body && body.characters > 24 && body.fontSize < 15) {
        add('readability', 'body-small', '長い説明文が15px未満です。本文を読みやすい大きさに調整してください。', 7, block, { bodySize: 16 })
      }
      if (body && body.characters > 50 && (body.lineHeight ?? Infinity) / body.fontSize < 1.35) {
        add('readability', 'body-leading', '長文に対して行間が詰まっています。日本語の複数行で読みやすさを確認してください。', 5, block)
      }
      for (const text of [heading, body]) {
        if (!text?.background || !text.color) continue
        const requiredContrast = text === heading && text.fontSize >= 24 ? 3 : 4.5
        if (contrastRatio(text.color, text.background) < requiredContrast) {
          add('readability', 'text-contrast', '文字色と単色背景のコントラストが不足しています。', 12, block, { customText: readableOn(text.background) })
          break
        }
      }
      if (block.height > 1400 && heading && body && image == null && body.characters < 160) {
        add('spacing', 'isolated-copy', '短い文章の節が大きく開いています。意図的な間か、詰めて次の内容を見せるべきか確認してください。', 8, block, { spacing: 'compact' })
      }
      if (image && !image.naturalWidth) {
        add('crop', 'missing-image', '画像が読み込めず、構図を評価できません。素材を再確認してください。', 22, block)
      } else if (image && image.fit === 'cover' && image.naturalHeight && image.height && image.width) {
        const ratio = (image.width / image.height) / (image.naturalWidth / image.naturalHeight)
        if (Math.min(ratio, 1 / ratio) < .56) {
          const art = section.art?.layout === 'frame' && image.naturalWidth < image.naturalHeight
            ? { ...section.art, layout: 'column' as const, imageTreatment: 'inset' as const }
            : undefined
          add('crop', 'strong-image-crop', '画像の表示枠と原寸比率に大きな差があります。商品や文字ラベルが切れていないか確認してください。', 11, block,
            { fit: 'contain', ...(art ? { art } : {}) })
        }
      }
    }
    for (const dimension of Object.keys(penalties) as (keyof typeof penalties)[]) {
      penalties[dimension] = Math.max(penalties[dimension], localPenalties[dimension])
    }
  }
  return {
    scores: { hierarchy: points(penalties.hierarchy), spacing: points(penalties.spacing), readability: points(penalties.readability), crop: points(penalties.crop) },
    findings,
    suggestions: [...bySection.values()],
  }
}
