import { create } from 'zustand'
import type { Project } from './contracts'

type Editor = {
  project: Project | null
  past: Project[]
  future: Project[]
  selected: string | null
  open: (project: Project) => void
  select: (id: string) => void
  change: (update: (project: Project) => Project) => void
  undo: () => void
  redo: () => void
}

const stamp = (project: Project) => ({ ...project, updatedAt: new Date().toISOString() })
const selection = (project: Project, selected: string | null) =>
  selected && project.sections[selected] ? selected : project.order[0] ?? null

export const useEditor = create<Editor>((set) => ({
  project: null,
  past: [],
  future: [],
  selected: null,
  open: project => set({
    project, past: [], future: [],
    selected: project.order.find(id => project.sections[id].type === 'Hero') ?? project.order[0] ?? null,
  }),
  select: selected => set({ selected }),
  change: update => set(state => {
    if (!state.project) return state
    const project = stamp(update(state.project))
    return {
      project, past: [...state.past.slice(-39), state.project], future: [],
      selected: selection(project, state.selected),
    }
  }),
  undo: () => set(state => {
    const project = state.past.at(-1)
    if (!project || !state.project) return state
    return {
      project: stamp(project), selected: selection(project, state.selected),
      past: state.past.slice(0, -1), future: [state.project, ...state.future],
    }
  }),
  redo: () => set(state => {
    const [project, ...future] = state.future
    if (!project || !state.project) return state
    return {
      project: stamp(project), selected: selection(project, state.selected),
      past: [...state.past, state.project], future,
    }
  }),
}))
