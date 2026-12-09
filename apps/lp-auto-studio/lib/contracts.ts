import { z } from 'zod'
import { blockArtSchema, designSelectionSchema } from './design/style'
import { generationAsset } from './generation/schema'
import { researchSchema } from './research/schema'

export const sectionTypes = [
  'Header', 'Hero', 'CampaignBanner', 'ProductRail', 'BrandStory', 'Benefits',
  'IngredientFeature', 'IngredientGrid', 'ProductDetails', 'Comparison', 'HowToUse',
  'Lifestyle', 'EditorialImageText', 'Video', 'Testimonial', 'Awards', 'Offer',
  'FAQ', 'CTA', 'Footer',
] as const
export type SectionType = typeof sectionTypes[number]
export const pageSlug = z.enum(['index', 'products', 'story'])
export const projectType = z.enum(['brand', 'sales'])
export const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const link = z.string().max(2048).refine(value => {
  if (value === '' || /^(?:(?:index|products|story)\.html)?#[a-z0-9-]+$/i.test(value) ||
      /^(index|products|story)\.html$/.test(value)) return true
  if (!/^https?:\/\/[^\s]+$/i.test(value)) return false
  try {
    const url = new URL(value)
    return !url.username && !url.password
  } catch { return false }
})
const https = z.url({ protocol: /^https$/ })
export const assetSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(255),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  width: z.number().int().min(1).max(12000),
  height: z.number().int().min(1).max(12000),
  source: z.string().min(1).max(2048),
  license: z.string().min(1).max(512),
  createdAt: z.iso.datetime(),
  generation: generationAsset.optional(),
  purpose: z.enum(['reference', 'product', ...sectionTypes]).optional(),
})
export const sectionSchema = z.object({
  id: z.uuid(),
  type: z.enum(sectionTypes),
  hidden: z.boolean(),
  heading: z.string().max(240),
  eyebrow: z.string().max(100),
  body: z.string().max(4000),
  variant: z.enum(['center', 'split', 'reverse', 'feature']),
  page: pageSlug.optional(),
  art: blockArtSchema.optional(),
  headlineScale: z.number().int().min(80).max(145).optional(),
  bodySize: z.number().int().min(14).max(22).optional(),
  customBackground: color.optional(),
  customText: color.optional(),
  motion: z.enum(['none', 'reveal', 'type', 'image']).optional(),
  stage: z.boolean().optional(),
  evidence: z.array(z.object({
    field: z.string().max(32), value: z.string().max(1200), source: z.string().max(2048).nullable(),
  })).max(20).optional(),
  tone: z.enum(['base', 'surface', 'primary']),
  spacing: z.enum(['compact', 'normal', 'airy']),
  assetId: z.uuid().nullable(),
  alt: z.string().max(500),
  focalX: z.number().int().min(0).max(100),
  focalY: z.number().int().min(0).max(100),
  fit: z.enum(['cover', 'contain']),
  cta: z.string().max(100),
  href: link,
  video: z.union([https, z.literal('')]),
  sources: z.array(https).max(10),
  verified: z.boolean(),
  items: z.array(z.object({ title: z.string().max(240), text: z.string().max(2000) })).max(20),
})
export const projectSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.uuid(),
  type: projectType,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(300),
  updatedAt: z.iso.datetime(),
  theme: z.object({
    background: color,
    surface: color,
    text: color,
    primary: color,
    accent: color,
    onPrimary: color,
    onAccent: color.optional(),
    typography: z.enum(['serif', 'sans']),
  }),
  research: researchSchema.optional(),
  design: designSelectionSchema.optional(),
  splitBrandPages: z.boolean().optional(),
  assets: z.record(z.uuid(), assetSchema),
  order: z.array(z.uuid()).max(100),
  sections: z.record(z.uuid(), sectionSchema),
}).superRefine((project, context) => {
  const ids = Object.keys(project.sections)
  if (ids.length !== project.order.length || new Set(project.order).size !== ids.length ||
      project.order.some(id => project.sections[id]?.id !== id)) {
    context.addIssue({ code: 'custom', path: ['order'], message: 'セクションの順序が不正です' })
  }
  for (const [id, section] of Object.entries(project.sections)) {
    if (section.assetId && !project.assets[section.assetId]) {
      context.addIssue({ code: 'custom', path: ['sections', id, 'assetId'], message: '画像が見つかりません' })
    }
  }
  for (const [id, asset] of Object.entries(project.assets)) {
    if (id !== asset.id) context.addIssue({ code: 'custom', path: ['assets', id], message: '画像 ID が一致しません' })
  }
})

export type Project = z.infer<typeof projectSchema>
export type Section = z.infer<typeof sectionSchema>
export type Asset = z.infer<typeof assetSchema>
