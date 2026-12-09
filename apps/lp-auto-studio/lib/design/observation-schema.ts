import { z } from 'zod'

export const designAspectLabels = {
  architecture: '情報設計',
  gaze: '視線誘導',
  palette: '配色比率',
  typesetting: '文字組み',
  'font-pairing': 'フォントの組み合わせ',
  density: '余白と密度',
  composition: '写真の構図',
  placement: '商品の配置',
  texture: '背景の質感',
  lighting: '光と影',
  continuity: 'セクション間の連続性',
  conversion: '購入導線',
  motion: 'モーション演出',
} as const

export type DesignAspect = keyof typeof designAspectLabels

export const designObservationSchema = z.object({
  aspect: z.enum(Object.keys(designAspectLabels) as [DesignAspect, ...DesignAspect[]]),
  status: z.enum(['observed', 'inferred', 'unverified']),
  detail: z.string().max(420),
})
export type DesignObservation = z.infer<typeof designObservationSchema>
export const designObservationsSchema = z.array(designObservationSchema).max(16)
