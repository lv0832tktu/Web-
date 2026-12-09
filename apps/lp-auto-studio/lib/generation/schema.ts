import { z } from 'zod'
import { creativeSchema } from '../research/schema'

export const sizes = ['1536x1024', '1024x1024', '1024x1536'] as const
export const roles = ['hero', 'still-life', 'ingredient', 'texture', 'lifestyle', 'portrait', 'background', 'illustration', 'luxury-background', 'liquid', 'usage', 'scientific', 'decorative'] as const
export const generationPlan = z.object({
  projectId: z.uuid(), sectionId: z.uuid(),
  provider: z.enum(['openai', 'replicate']),
  operation: z.enum(['generate', 'edit', 'variation', 'outpaint']),
  workflowBudget: z.number().int().positive().max(100_000_000).optional(),
  referenceGuide: z.boolean().optional(),
  size: z.enum(sizes), role: z.enum(roles),
  project: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(1000),
  revision: z.string().max(600),
  creative: creativeSchema.refine(brief => !!brief.approvedAt, '承認済みの企画が必要です。'),
  package: z.boolean(),
  sourceAssetId: z.uuid().nullable(),
  focal: z.enum(['left', 'center', 'right']),
  scale: z.number().int().min(20).max(80),
})
export type GenerationPlan = z.infer<typeof generationPlan>
export type Provider = GenerationPlan['provider']
export const reportSchema = z.object({
  width: z.number(), height: z.number(), bytes: z.number(),
  brightness: z.number(), contrast: z.number(), entropy: z.number(), warnings: z.array(z.string()),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  productComposite: z.boolean(),
})
export type Report = z.infer<typeof reportSchema>
export const generationAsset = z.object({
  jobId: z.uuid(),
  provider: z.enum(['openai', 'replicate']),
  model: z.string().max(180),
  promptVersion: z.literal(1),
  prompt: z.string().max(5000),
  sourceAssetIds: z.array(z.uuid()).max(4),
  operation: generationPlan.shape.operation,
  size: generationPlan.shape.size,
  role: generationPlan.shape.role,
  estimateMicrousd: z.number().int().nonnegative(),
  actualMicrousd: z.number().int().nonnegative().nullable(),
  review: reportSchema,
  approvedAt: z.iso.datetime(),
})
export const jobSchema = z.object({
  id: z.uuid(), project_id: z.uuid(), status: z.enum(['quoted', 'running', 'succeeded', 'failed', 'cancelled']),
  model: z.string(), provider: generationPlan.shape.provider, estimate: z.number().int(),
  plan: generationPlan, prompt: z.string(), created_at: z.iso.datetime({ offset: true }),
  reserved_at: z.iso.datetime({ offset: true }).nullable().optional(),
  report: reportSchema.nullable(), failure: z.string().nullable(),
})
export type Job = z.infer<typeof jobSchema>
export const dollars = (micros: number) => `USD ${(micros / 1_000_000).toFixed(4)}`
