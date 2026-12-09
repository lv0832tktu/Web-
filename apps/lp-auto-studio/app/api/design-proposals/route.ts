import { z } from 'zod'
import { projectSchema } from '../../../lib/contracts'
import { designProposals } from '../../../lib/design/planner'
import { sectorSchema } from '../../../lib/design/planner-schema'
import { limitedBody } from '../../../lib/request-body'

export const runtime = 'nodejs'
const input = z.object({ project: projectSchema, sector: sectorSchema.optional() })

export async function POST(request: Request) {
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder().decode(await limitedBody(request, 850_000)))
  } catch (error) {
    return Response.json({ error: '案件データを読み込めませんでした。' },
      { status: error instanceof RangeError ? 413 : 400 })
  }
  const parsed = input.safeParse(data)
  if (!parsed.success) return Response.json({ error: '案件データまたは業種が無効です。' }, { status: 400 })
  return Response.json(designProposals(parsed.data.project, parsed.data.sector))
}
