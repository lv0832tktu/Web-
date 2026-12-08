import { z } from 'zod'
import { projectSchema } from '../../../lib/contracts'
import { supabaseForUser } from '../../../lib/supabase'

function connect(request: Request) {
  const authorization = request.headers.get('authorization')
  return authorization?.startsWith('Bearer ') ? supabaseForUser(authorization.slice(7)) : null
}

export async function GET(request: Request) {
  const db = connect(request)
  if (!db) return Response.json({ error: 'Supabase session required' }, { status: 401 })
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return Response.json({ error: 'Invalid project ID' }, { status: 400 })
  const { data, error } = await db.from('studio_projects').select('document').eq('id', id.data).maybeSingle()
  if (error) return Response.json({ error: 'Project read failed' }, { status: 403 })
  if (!data) return Response.json({ error: 'Project not found' }, { status: 404 })
  return Response.json(projectSchema.parse(data.document), { headers: { 'Cache-Control': 'no-store' } })
}

export async function PUT(request: Request) {
  const db = connect(request)
  if (!db) return Response.json({ error: 'Supabase session required' }, { status: 401 })
  // Bound the streamed body before parsing JSON, including chunked requests.
  const reader = request.body?.pipeThrough(new TextDecoderStream()).getReader()
  if (!reader) return Response.json({ error: 'Project required' }, { status: 400 })
  let raw = ''
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    raw += chunk.value
    if (raw.length > 1_000_000) {
      await reader.cancel()
      return Response.json({ error: 'Project too large' }, { status: 413 })
    }
  }
  let json: unknown
  try { json = JSON.parse(raw) } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }
  const project = projectSchema.safeParse(json)
  if (!project.success) return Response.json({ error: 'Invalid project' }, { status: 400 })
  const { error } = await db.from('studio_projects').upsert({
    id: project.data.id, document: project.data, updated_at: new Date().toISOString(),
  })
  if (error) return Response.json({ error: 'Project save failed' }, { status: 403 })
  return new Response(null, { status: 204 })
}
