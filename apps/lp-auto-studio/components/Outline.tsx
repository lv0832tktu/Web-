'use client'

import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { EyeOff, GripVertical, Layers3, Plus } from 'lucide-react'
import type { Project, Section } from '../lib/contracts'
import { library } from '../lib/library'

function OutlineRow({ section, selected, choose, step }: {
  section: Section; selected: boolean; choose: () => void; step: (delta: number) => void
}) {
  const sortable = useSortable({ id: section.id })
  const label = library[section.type].label
  return <li className={selected ? 'outline-row is-selected' : 'outline-row'} ref={sortable.setNodeRef}
    style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}>
    <button className="icon drag" ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}
      aria-describedby="outline-keyboard" aria-label={`${label}を並べ替え`} onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        step(event.key === 'ArrowUp' ? -1 : 1)
      }}>
      <GripVertical size={16} />
    </button>
    <button className="outline-select" aria-current={selected ? 'true' : undefined} onClick={choose}>
      <span className="outline-dot" aria-hidden="true" />
      <span>{label}</span>
      {section.hidden && <EyeOff size={15} aria-label="非表示" />}
    </button>
  </li>
}

export function Outline({ project, selected, select, move, add }: {
  project: Project; selected: string | null; select: (id: string) => void
  move: (source: string, target: string) => void; add: () => void
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  return <aside className="outline panel" aria-label="構成">
    <div className="panel-heading"><Layers3 size={17} /><h2>ページ構成</h2></div>
    <span id="outline-keyboard" className="sr-only">上下の矢印キーで移動します。</span>
    <DndContext id="studio-outline" sensors={sensors} collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => { if (over && active.id !== over.id) move(String(active.id), String(over.id)) }}>
      <SortableContext items={project.order} strategy={verticalListSortingStrategy}>
        <ul className="outline-list">
          {project.order.map((id, index) => <OutlineRow key={id} section={project.sections[id]} selected={id === selected}
            choose={() => select(id)} step={delta => {
              const target = project.order[index + delta]
              if (target) move(id, target)
            }} />)}
        </ul>
      </SortableContext>
    </DndContext>
    <button className="button outline-add" onClick={add}><Plus size={16} />セクションを追加</button>
  </aside>
}
