import { projectSchema, type Project, type Section } from '../contracts'
import { contrastRatio, readableOn } from '../colors'
import type { Proposal } from './planner-schema'

const pictureBlocks = new Set<Section['type']>(['Hero', 'EditorialImageText', 'Lifestyle', 'BrandStory', 'IngredientFeature'])
const details = new Set<Section['type']>(['Benefits', 'IngredientGrid', 'ProductDetails', 'Comparison', 'HowToUse', 'FAQ'])

export function applyProposal(project: Project, proposal: Proposal, sector: string): Project {
  const { layout, typography, rhythm, imageTreatment, writing } = proposal
  const sections = Object.fromEntries(project.order.map((id, position) => {
    const section = project.sections[id]
    if (section.type === 'Header' || section.type === 'Footer') return [id, section]
    const hero = section.type === 'Hero'
    const visual = pictureBlocks.has(section.type)
    const art: NonNullable<Section['art']> = {
      layout: hero ? layout : details.has(section.type) ? 'rail'
        : visual ? (layout === 'spread' ? 'inset' : position % 2 ? 'column' : 'spread')
          : layout === 'frame' ? 'frame' : 'column',
      align: hero ? proposal.imagePlacement : position % 2 ? 'right' : 'left',
      writing: visual && section.type !== 'Lifestyle' ? writing : 'horizontal',
      imageTreatment: visual ? imageTreatment : 'inset',
    }
    const spacing = hero || rhythm === 'expansive' && visual ? 'airy'
      : rhythm === 'modular' && details.has(section.type) ? 'compact' : 'normal'
    return [id, {
      ...section, art, spacing, headlineScale: hero ? proposal.headingScale : visual ? 104 : 90,
      motion: hero ? proposal.motion : section.motion,
    } satisfies Section]
  }))
  const { background, surface, primary, accent } = proposal.palette
  const text = contrastRatio(proposal.palette.text, background) >= 4.5 &&
    contrastRatio(proposal.palette.text, surface) >= 4.5 ? proposal.palette.text : '#171b19'
  return {
    ...project,
    design: { proposalId: proposal.id, name: proposal.name, sector, recipeIds: proposal.recipes.map(recipe => recipe.id), style: { layout, typography, rhythm, imageTreatment, writing } },
    theme: { ...project.theme, ...proposal.palette, text, onPrimary: readableOn(primary), onAccent: readableOn(accent),
      typography: typography === 'sans' ? 'sans' : 'serif' },
    sections,
  }
}

type Tuning = Pick<Section, 'art' | 'headlineScale' | 'bodySize' | 'spacing' | 'fit' | 'customText' | 'customBackground'>
export function refineDesign(project: Project, suggestions: (Partial<Tuning> & { sectionId: string })[]): Project {
  const sections = { ...project.sections }
  for (const item of suggestions) {
    const section = sections[item.sectionId]
    if (!section) continue
    const { sectionId, ...changes } = item
    sections[sectionId] = { ...section, ...changes }
  }
  return { ...project, sections, design: project.design && { ...project.design, approval: undefined } }
}

export function designDocument(project: Project) {
  const { design, research, updatedAt: _updatedAt, ...document } = projectSchema.parse(project)
  // Serialize the validated routed page, asset metadata and design tokens.
  return JSON.stringify([document, design?.style, research?.facts])
}

export async function designFingerprint(project: Project) {
  const data = designDocument(project)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))),
    byte => byte.toString(16).padStart(2, '0')).join('')
}
