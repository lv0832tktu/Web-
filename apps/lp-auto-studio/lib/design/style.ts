import { z } from 'zod'

export const artDirectionSchema = z.object({
  layout: z.enum(['spread', 'column', 'frame', 'inset', 'rail']),
  typography: z.enum(['serif', 'sans', 'mixed']),
  rhythm: z.enum(['quiet', 'modular', 'expansive']),
  imageTreatment: z.enum(['full', 'inset', 'border']),
  writing: z.enum(['vertical', 'horizontal']),
})
export const blockArtSchema = z.object({
  layout: artDirectionSchema.shape.layout,
  align: z.enum(['left', 'right', 'full']),
  writing: artDirectionSchema.shape.writing,
  imageTreatment: artDirectionSchema.shape.imageTreatment,
})
export const designSelectionSchema = z.object({
  proposalId: z.string().max(100),
  name: z.string().max(160),
  sector: z.string().max(80),
  recipeIds: z.array(z.string().max(40)).max(20),
  style: artDirectionSchema,
  approval: z.object({
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    approvedAt: z.iso.datetime(),
    pages: z.array(z.enum(['index', 'products', 'story'])).min(1).max(3),
    note: z.string().trim().min(1).max(1000),
  }).optional(),
})
