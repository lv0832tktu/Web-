import type { GenerationPlan } from './schema'

const roleDirection = {
  hero: 'Premium hero photograph, decisive silhouette and large calm negative space.',
  'still-life': 'Precisely arranged studio still life with believable proportions and physical materials.',
  ingredient: 'Macro photograph of the user-specified material, shallow depth of field and fine texture.',
  texture: 'Tactile material study, abstract but physically plausible, even exposure.',
  lifestyle: 'Believable candid lifestyle setting, restrained props and uncluttered environment.',
  portrait: 'Editorial portrait with natural anatomy, hands and skin texture.',
  background: 'Clean studio scene with coherent depth, practical surface and no central objects.',
  'luxury-background': 'Premium set design using restrained materials, measured highlights and a quiet arrangement of planes.',
  liquid: 'High-speed studio image of physically plausible liquid refraction, rounded droplets and subtle caustics.',
  usage: 'One believable usage scene focused on hands, ergonomics, and clear space for the supplied product layer.',
  scientific: 'A neutral conceptual explanation diagram based only on supplied evidence; abstract visual forms only. Avoid invented mechanisms, anatomical effects, numbers, charts, captions, and labels.',
  decorative: 'An original restrained decorative graphic using purposeful shape, rhythm and texture with ample negative space.',
  illustration: 'Original editorial illustration with consistent geometry, material and line treatment.',
}

export function buildPrompt(plan: GenerationPlan) {
  const { creative } = plan
  const placement = plan.package
    ? `Generate only the environment. Leave a clean, unobstructed area in the ${plan.focal} lower portion for an original product photograph composited afterwards. Do not draw any product, box, packaging, labels or logos.`
    : `Place the subject toward the ${plan.focal}; preserve a quiet area for HTML headlines.`
  return [
    roleDirection[plan.role], `Product context: ${plan.project}. Scene or material: ${plan.subject}.`,
    `Art direction: ${creative.artDirection}. Lens, lighting and perspective: ${creative.photography}.`,
    `Shared color anchors: ${creative.palette.join(', ')}. Tone: ${creative.tone}.`,
    placement, `Frame: ${plan.size}. Do not include writing, captions, prices, buttons, watermarks, text overlays or invented trademarks.`,
    plan.referenceGuide ? 'Use the separate rights-cleared sample only as lighting, depth and composition guidance. Do not reproduce its objects, graphics, brand identifiers or layout exactly.' : '',
    plan.operation === 'outpaint' ? `Extend the environment outside the preserved photo to the canvas edges; match perspective and lighting at the seams. ${plan.revision}` : '',
    plan.operation === 'edit' ? `Revise the masked portion only. Keep camera geometry, lighting and palette outside it. Change: ${plan.revision}.` : '',
    plan.operation === 'variation' ? `Create an independent variant, preserving the shared art direction. Variation: ${plan.revision || 'change framing and props with coherent lighting'}.` : '',
    plan.operation === 'generate' && plan.revision ? `Additional direction: ${plan.revision}.` : '',
  ].filter(Boolean).join('\n')
}
