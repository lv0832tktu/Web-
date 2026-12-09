import { z } from 'zod'

const fraction = z.number().min(0).max(1)
const hex = z.string().regex(/^#[\da-f]{6}$/i)
export const creativeEditSchema = z.object({
  ratio: z.enum(['wide', 'square', 'portrait']),
  resolution: z.union([z.literal(1024), z.literal(1536), z.literal(2048)]),
  backgroundMode: z.enum(['cover', 'contain']),
  fill: hex,
  brightness: z.number().min(.5).max(1.5),
  saturation: z.number().min(0).max(2),
  warmth: z.number().min(-.25).max(.25),
  shadow: fraction,
  x: fraction,
  y: fraction,
  scale: z.number().min(.1).max(.88),
  productVisible: z.boolean(),
  backgroundVisible: z.boolean(),
  crop: z.object({ left: fraction, top: fraction, right: fraction, bottom: fraction })
    .refine(box => box.right - box.left >= .05 && box.bottom - box.top >= .05),
  cutout: z.enum(['keep', 'edge', 'polygon']),
  keyTolerance: z.number().int().min(5).max(140),
  polygon: z.array(z.object({ x: fraction, y: fraction })).max(32),
  palette: z.array(hex).max(5),
}).refine(value => value.cutout !== 'polygon' || value.polygon.length >= 3, { path: ['polygon'] })

export type CreativeEdit = z.infer<typeof creativeEditSchema>
export const starterEdit: CreativeEdit = {
  ratio: 'wide', resolution: 1536, backgroundMode: 'cover', fill: '#eee9e0',
  brightness: 1, saturation: 1, warmth: 0, shadow: .25, x: .67, y: .9, scale: .65,
  productVisible: true, backgroundVisible: true,
  crop: { left: 0, top: 0, right: 1, bottom: 1 }, cutout: 'keep', keyTolerance: 42, polygon: [], palette: [],
}
export const creativeReportSchema = z.object({
  width: z.number().int(), height: z.number().int(),
  sourceBackground: z.object({ width: z.number(), height: z.number() }).optional(),
  sourceProduct: z.object({ width: z.number(), height: z.number() }).optional(),
  luminosity: z.number(), contrast: z.number(), shadowShare: z.number(), highlightShare: z.number(),
  detailZone: z.enum(['left', 'center', 'right', 'undetermined']),
  brandShare: z.number().nullable(), productIntegrity: z.number().nullable(),
  warnings: z.array(z.string()), revisionPrompt: z.string(),
  review: z.array(z.string()),
})
export type CreativeReport = z.infer<typeof creativeReportSchema>
