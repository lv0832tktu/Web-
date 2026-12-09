import { z } from 'zod'
import sectorData from './planner-sectors.json'

export const sectorIds = [
  'luxury-cosmetics', 'skincare', 'supplements', 'health-food', 'fashion',
  'restaurant', 'corporate', 'saas', 'medical-beauty', 'industrial', 'creative',
] as const
export const sectorSchema = z.enum(sectorIds)
export type Sector = z.infer<typeof sectorSchema>
export const sectorLabels = Object.fromEntries(sectorData.map(sector => [sector.id, sector.label])) as Record<Sector, string>

export const layoutSchema = z.enum(['spread', 'column', 'frame', 'inset', 'rail'])
export type ProposalLayout = z.infer<typeof layoutSchema>
const hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const score = z.number().int().min(0).max(100)
export const roleIds = [
  'orchestrator', 'requirements', 'design-research', 'creative-director', 'ui-ux',
  'copy-seo', 'visual-assets', 'motion-designer', 'frontend', 'responsive',
  'quality-assurance', 'design-review', 'delivery',
] as const
export type Role = typeof roleIds[number]
export const roleLabels: Record<Role, string> = {
  orchestrator: '統括', requirements: '要件', 'design-research': '参考調査', 'creative-director': '創作方針',
  'ui-ux': '情報設計', 'copy-seo': 'コピー・SEO', 'visual-assets': '素材', 'motion-designer': '動き',
  frontend: '実装', responsive: '端末対応', 'quality-assurance': '品質検査', 'design-review': 'デザインレビュー', delivery: '納品',
}

export const proposalSchema = z.object({
  id: z.string().regex(/^design-[a-z0-9]+-(spread|column|frame|inset|rail)$/),
  name: z.string().min(1).max(80),
  concept: z.string().min(1).max(500),
  layout: layoutSchema,
  typography: z.enum(['serif', 'sans', 'mixed']),
  writing: z.enum(['horizontal', 'vertical']),
  headingScale: z.number().int().min(80).max(145),
  palette: z.object({ background: hex, surface: hex, text: hex, primary: hex, accent: hex, onPrimary: hex, onAccent: hex }),
  rhythm: z.enum(['quiet', 'modular', 'expansive']),
  imageTreatment: z.enum(['full', 'inset', 'border']),
  imagePlacement: z.enum(['left', 'right', 'full']),
  motion: z.enum(['none', 'reveal', 'image']),
  scores: z.object({ fit: score, originality: score, legibility: score, persuasion: score }),
  rationale: z.array(z.string().max(250)).min(3).max(8),
  recipes: z.array(z.object({
    id: z.string().regex(/^(BNR|LP|WEB|UI)-\d{5}$/),
    genre: z.enum(['banner-sns', 'lp', 'website', 'uiux']),
    style: z.string().max(40),
    principle: z.string().max(160),
  })).max(4),
  roles: z.array(z.object({
    role: z.enum(roleIds), state: z.enum(['ready', 'needs-review']), summary: z.string().max(250),
  })).length(roleIds.length).refine(roles => new Set(roles.map(role => role.role)).size === roleIds.length),
})
export const proposalResultSchema = z.object({
  sector: sectorSchema,
  totalRecipes: z.number().int().positive(),
  proposals: z.array(proposalSchema).min(3).max(5),
  recommendedId: z.string().max(80),
}).refine(plan => new Set(plan.proposals.map(proposal => proposal.layout)).size === plan.proposals.length &&
  plan.proposals.some(proposal => proposal.id === plan.recommendedId))
export type Proposal = z.infer<typeof proposalSchema>
export type ProposalResult = z.infer<typeof proposalResultSchema>
