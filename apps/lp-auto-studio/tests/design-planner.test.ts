import { describe, expect, it } from 'vitest'
import { designProposals } from '../lib/design/planner'
import { proposalResultSchema, roleIds, sectorIds } from '../lib/design/planner-schema'
import index from '../lib/design/planner-recipe-index.json'
import { contrastRatio } from '../lib/colors'
import { newProject } from '../lib/library'
import type { Project } from '../lib/contracts'
import { emptyResearch } from '../lib/research/schema'

function project(name: string, notes = '', type: Project['type'] = 'sales'): Project {
  const value = newProject(name, type)
  return { ...value, research: { ...emptyResearch, notes, productName: name } }
}

describe('M6 design proposals', () => {
  it('aggregates the 40,000-record corpus across all genres', () => {
    expect(index.byGenre).toEqual({ 'banner-sns': 10000, lp: 10000, website: 10000, uiux: 10000 })
    const result = designProposals(project('高級化粧品 月花'))
    expect(result.totalRecipes).toBe(40000)
    expect(result.proposals.every(proposal => proposal.recipes.length === 4)).toBe(true)
    expect(new Set(result.proposals.flatMap(proposal => proposal.recipes.map(recipe => recipe.genre))).size).toBe(4)
    expect(Object.keys(result.proposals[0].recipes[0]).sort()).toEqual(['genre', 'id', 'principle', 'style'])
  })

  it.each(sectorIds)('produces three independent, accessible strategies for %s', sector => {
    const result = designProposals(project('構想のための架空ブランド'), sector)
    expect(proposalResultSchema.parse(result)).toEqual(result)
    expect(result.proposals).toHaveLength(3)
    expect(new Set(result.proposals.map(proposal => proposal.layout)).size).toBe(3)
    expect(new Set(result.proposals.map(proposal => proposal.palette.primary)).size).toBe(3)
    expect(result.recommendedId).toBe(result.proposals[0].id)
    for (const proposal of result.proposals) {
      expect(proposal.roles.map(role => role.role)).toEqual(roleIds)
      expect(proposal.roles.find(role => role.role === 'design-review')?.state).toBe('needs-review')
      expect(contrastRatio(proposal.palette.text, proposal.palette.background)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(proposal.palette.onAccent, proposal.palette.accent)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('responds to identity and brief, keeping controls and project facts deterministic', () => {
    const input = project('月光 香水', '縦書き。暖色。動き不要。')
    const result = designProposals(input)
    expect(result.sector).toBe('luxury-cosmetics')
    expect(result.proposals.some(proposal => proposal.writing === 'vertical')).toBe(true)
    expect(result.proposals.every(proposal => proposal.motion === 'none')).toBe(true)
    expect(designProposals(input)).toEqual(result)
    const sameSector = designProposals(project('夜明け 香水', '縦書き。寒色。暗色。'))
    expect(sameSector.sector).toBe(result.sector)
    expect(sameSector.proposals[0].palette).not.toEqual(result.proposals[0].palette)
    expect(sameSector.proposals[0].concept).toContain('夜明け 香水')
  })
})

it('uses inferred photo placement and sampled CSS evidence without echoing reference artwork', () => {
  const input = project('月光 香水', '縦書き。')
  const start = designProposals(input)
  const untouched = start.proposals.find(proposal => proposal.layout === 'spread')!
  const withEvidence = designProposals({
    ...input,
    research: {
      ...input.research!,
      references: [{
        url: 'https://example.com/', retrievedAt: '2026-12-01T00:00:00.000Z', blocks: [], palette: ['#abcdef'],
        typography: [], spacing: [], media: { images: 1, videos: 0, landscape: 0, portrait: 1, square: 0 }, ctas: 1,
        design: [
          { aspect: 'density', status: 'observed', detail: '参考作品固有の86px' },
          { aspect: 'continuity', status: 'inferred', detail: '参考作品の独自調査' },
          { aspect: 'motion', status: 'observed', detail: 'opacity .071 keyframe' },
        ],
      }],
      referenceImages: [{
        id: '00000000-0000-4000-8000-000000000001', width: 600, height: 900, brightness: 200,
        design: [{ aspect: 'placement', status: 'inferred', detail: untouched.imagePlacement === 'left'
          ? '右中央の細部が目立ちます。' : '左中央の細部が目立ちます。' }],
      }],
    },
  })
  const edited = withEvidence.proposals.find(proposal => proposal.layout === 'spread')!
  const inset = withEvidence.proposals.find(proposal => proposal.layout === 'inset')!
  expect(edited.imagePlacement).not.toBe(untouched.imagePlacement)
  expect(inset.rhythm).toBe('modular')
  expect(inset.motion).toBe('image')
  expect(JSON.stringify(withEvidence)).not.toMatch(/#abcdef|参考作品固有の86px|\.071/)
})
