import { z } from 'zod'
import { designObservationsSchema } from '../design/observation-schema'

export const publicUrl = z.url({ protocol: /^https?$/ }).max(2048)
export const researchRequest = z.object({
  productName: z.string().trim().max(120),
  productUrl: z.union([publicUrl, z.literal('')]),
  references: z.array(publicUrl).max(3),
  discoveryUrl: z.union([publicUrl, z.literal('')]).optional(),
})
export const factSchema = z.object({
  field: z.enum(['name', 'description', 'price', 'features', 'claim', 'image', 'ingredients', 'usage', 'faq', 'brand', 'purchase']),
  value: z.string().trim().min(1).max(1200),
  source: publicUrl.nullable(),
  retrievedAt: z.iso.datetime(),
  status: z.enum(['needs-confirmation', 'verified', 'user-provided']),
  confidence: z.number().min(0).max(1),
})
export const referenceSchema = z.object({
  url: publicUrl,
  retrievedAt: z.iso.datetime(),
  blocks: z.array(z.string().max(64)).max(24),
  palette: z.array(z.string().max(40)).max(12),
  typography: z.array(z.string().max(120)).max(10),
  spacing: z.array(z.string().max(70)).max(10),
  media: z.object({ images: z.number().int(), videos: z.number().int(), landscape: z.number().int(), portrait: z.number().int(), square: z.number().int() }),
  ctas: z.number().int(),
  design: designObservationsSchema.optional(),
})
export const directions = ['editorial', 'botanical', 'precision', 'commerce'] as const
export const creativeSchema = z.object({
  direction: z.enum(directions),
  audience: z.string().max(500),
  positioning: z.string().max(500),
  tone: z.string().max(500),
  artDirection: z.string().max(1000),
  photography: z.string().max(1000),
  rhythm: z.string().max(500),
  motion: z.string().max(300),
  palette: z.array(z.string().regex(/^#[a-f0-9]{6}$/i)).length(3),
  typography: z.enum(['serif', 'sans']),
  outline: z.array(z.string().max(64)).max(20),
  approvedAt: z.iso.datetime().nullable(),
})
export const researchSchema = z.object({
  productName: z.string().max(120),
  productUrl: z.string().max(2048),
  referenceInput: z.string().max(6500),
  notes: z.string().max(2000),
  referenceImages: z.array(z.object({
    id: z.uuid(), width: z.number().int().positive(), height: z.number().int().positive(),
    brightness: z.number().min(0).max(255),
    design: designObservationsSchema.optional(),
  })).max(6).optional(),
  facts: z.array(factSchema).max(40),
  references: z.array(referenceSchema).max(3),
  creative: creativeSchema.nullable(),
})
export type Fact = z.infer<typeof factSchema>
export type ReferenceAnalysis = z.infer<typeof referenceSchema>
export type Creative = z.infer<typeof creativeSchema>
export type Research = z.infer<typeof researchSchema>
export const emptyResearch: Research = {
  productName: '', productUrl: '', referenceInput: '', notes: '', facts: [], references: [], creative: null,
}
