import { z } from 'zod'
import { blockArtSchema } from './style'
import { projectSchema } from '../contracts'

export const reviewPageSchema = z.enum(['index', 'products', 'story'])
export const reviewIdSchema = z.string().regex(/^[a-z0-9-]{1,40}$/)
export const reviewInputSchema = z.array(z.object({ id: reviewIdSchema, project: projectSchema }))
  .min(1).max(4).refine(entries => new Set(entries.map(entry => entry.id)).size === entries.length,
    'レビュー対象のIDが重複しています。')
export const reviewDimensionSchema = z.enum(['hierarchy', 'spacing', 'readability', 'crop', 'color'])

const captureSchema = z.object({
  viewport: z.number().int().positive(),
  imageWidth: z.number().int().positive(),
  imageHeight: z.number().int().positive(),
  pageHeight: z.number().int().positive(),
  capturedHeight: z.number().int().positive(),
  luminanceRange: z.number().min(0).max(255),
})
const rating = z.number().int().min(0).max(100)
export const reviewFindingSchema = z.object({
  code: z.string(),
  dimension: reviewDimensionSchema,
  message: z.string(),
  viewport: z.number().int().positive().optional(),
  sectionId: z.string().uuid().optional(),
})
export const reviewSuggestionSchema = z.object({
  sectionId: z.string().uuid(),
  art: blockArtSchema.optional(),
  headlineScale: z.number().int().min(80).max(145).optional(),
  bodySize: z.number().int().min(14).max(22).optional(),
  spacing: z.enum(['compact', 'normal', 'airy']).optional(),
  fit: z.enum(['contain', 'cover']).optional(),
  customText: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  customBackground: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
})
export const visualReviewSchema = z.object({
  id: reviewIdSchema,
  desktop: z.string().startsWith('data:image/webp;base64,'),
  mobile: z.string().startsWith('data:image/webp;base64,'),
  coverage: z.object({ desktop: captureSchema, mobile: captureSchema }),
  scores: z.object({ hierarchy: rating, spacing: rating, readability: rating, crop: rating }),
  findings: z.array(reviewFindingSchema),
  suggestions: z.array(reviewSuggestionSchema),
})
export const visionReviewSchema = z.object({
  id: reviewIdSchema,
  summary: z.string().max(800),
  findings: z.array(z.object({ dimension: reviewDimensionSchema, message: z.string().max(320) })).max(8),
})
export const reviewResponseSchema = z.object({
  reviews: z.array(visualReviewSchema),
  vision: visionReviewSchema.optional(),
  visionError: z.string().optional(),
})
export type ReviewPage = z.infer<typeof reviewPageSchema>
export type ReviewInput = z.infer<typeof reviewInputSchema>
export type ReviewResult = z.infer<typeof visualReviewSchema>
export type ReviewSuggestion = z.infer<typeof reviewSuggestionSchema>
export type ReviewFinding = z.infer<typeof reviewFindingSchema>
export type ReviewResponse = z.infer<typeof reviewResponseSchema>
