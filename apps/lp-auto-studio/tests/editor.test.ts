import { expect, test } from 'vitest'
import { projectSchema } from '../lib/contracts'
import { newProject, newSection } from '../lib/library'
import { canRender, renderPage } from '../lib/renderer'
import { useEditor } from '../lib/editor-store'

test('both starter types satisfy the versioned contract', () => {
  for (const type of ['brand', 'sales'] as const) {
    const project = newProject('ブランド', type)
    expect(projectSchema.parse(project).type).toBe(type)
    expect(projectSchema.safeParse({ ...project, order: [project.order[0], ...project.order] }).success).toBe(false)
  }
})

test('HTML escapes user content and excludes hidden and unverified content', () => {
  const project = newProject('ブランド <script>', 'sales')
  const section = newSection('Testimonial', { heading: '引用 <em>名</em>', sources: ['https://example.org'] })
  const hidden = newSection('Benefits', { heading: '機密情報', hidden: true })
  project.order.push(section.id, hidden.id)
  project.sections[section.id] = section
  project.sections[hidden.id] = hidden
  expect(renderPage(project, {})).not.toContain('引用')
  section.verified = true
  const html = renderPage(project, {})
  expect(html).toContain('引用 &lt;em&gt;名&lt;/em&gt;')
  expect(html).toContain('&lt;script&gt;')
  expect(html).not.toContain('機密情報')
  const empty = project.order.find(id => project.sections[id].type === 'FAQ')!
  expect(html).not.toContain(empty)
  expect(renderPage(project, {}, { editing: true })).toContain(empty)
  expect(canRender(section)).toBe(true)
  expect(html.match(/<h1>/g)).toHaveLength(1)
  expect(html.match(/<main\b/g)).toHaveLength(1)
})

test('undo and redo preserve normalized state and clear redo after a new edit', () => {
  useEditor.getState().open(newProject('初稿', 'brand'))
  const changeName = (name: string) => useEditor.getState().change(project => ({ ...project, name }))
  changeName('第2稿')
  useEditor.getState().undo()
  expect(useEditor.getState().project?.name).toBe('初稿')
  useEditor.getState().redo()
  expect(useEditor.getState().project?.name).toBe('第2稿')
  useEditor.getState().undo()
  changeName('別案')
  expect(useEditor.getState().future).toHaveLength(0)
})
