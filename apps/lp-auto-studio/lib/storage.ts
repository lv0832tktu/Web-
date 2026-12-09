import { projectSchema, type Project } from './contracts'
import { terrace } from './library'

type Draft = { id: string; current: Project; history: Project[] }
let connection: Promise<IDBDatabase> | undefined

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('lp-auto-studio', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('drafts', { keyPath: 'id' })
      request.result.createObjectStore('images')
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        connection = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => {
      connection = undefined
      reject(request.error)
    }
    request.onblocked = () => reject(new Error('別のタブを閉じて再読み込みしてください。'))
  })
  return connection
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function commit(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('保存が中断されました。'))
  })
}

export async function listDrafts(): Promise<Project[]> {
  const db = await database()
  const drafts = await result<Draft[]>(db.transaction('drafts').objectStore('drafts').getAll())
  return drafts.flatMap(draft => {
    const parsed = projectSchema.safeParse(draft.current)
    return parsed.success ? [parsed.data] : []
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function versions(id: string): Promise<Project[]> {
  const db = await database()
  const draft = await result<Draft | undefined>(db.transaction('drafts').objectStore('drafts').get(id))
  return (draft?.history ?? []).flatMap(item => {
    const parsed = projectSchema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })
}

export async function saveDraft(project: Project) {
  const current = projectSchema.parse(project)
  const db = await database()
  const transaction = db.transaction('drafts', 'readwrite')
  const finished = commit(transaction)
  const store = transaction.objectStore('drafts')
  const request = store.get(current.id)
  request.onsuccess = () => {
    const previous = request.result as Draft | undefined
    const history = previous ? previous.history : []
    if (previous && JSON.stringify(previous.current) === JSON.stringify(current)) return
    store.put({
      id: current.id, current,
      history: previous ? [previous.current, ...history].slice(0, 12) : [],
    } satisfies Draft)
  }
  await finished
}

export async function saveImage(id: string, file: Blob, thumbnail?: Blob) {
  const db = await database()
  const transaction = db.transaction('images', 'readwrite')
  const finished = commit(transaction)
  const images = transaction.objectStore('images')
  images.put(file, id)
  if (thumbnail) images.put(thumbnail, id + ':thumbnail')
  await finished
}

export async function readImage(id: string, preview = false): Promise<Blob | undefined> {
  if (id === terrace.id) {
    const response = await fetch('/studio/terrace.webp')
    if (!response.ok) throw new Error('サンプル画像を読み込めません。')
    return response.blob()
  }
  const db = await database()
  const images = db.transaction('images').objectStore('images')
  const original = result<Blob | undefined>(images.get(id))
  if (!preview) return original
  const [file, thumbnail] = await Promise.all([original, result<Blob | undefined>(images.get(id + ':thumbnail'))])
  return thumbnail ?? file
}

type CreativeLayers = {
  edit: import('./creative-image/schema').CreativeEdit
  product: Blob | null
  background: Blob | null
  reference: Blob | null
}
const layersKey = (projectId: string, sectionId: string) => `creative:${projectId}:${sectionId}`

export async function saveCreativeLayers(projectId: string, sectionId: string, layers: CreativeLayers) {
  const db = await database()
  const transaction = db.transaction('images', 'readwrite')
  const finished = commit(transaction)
  transaction.objectStore('images').put(layers, layersKey(projectId, sectionId))
  await finished
}

export async function readCreativeLayers(projectId: string, sectionId: string): Promise<CreativeLayers | undefined> {
  const db = await database()
  return result(db.transaction('images').objectStore('images').get(layersKey(projectId, sectionId)))
}

export type WorkflowArchive = { current: import('./workflow/model').Run; history: import('./workflow/model').Run[] }
export async function readWorkflow(projectId: string): Promise<WorkflowArchive | undefined> {
  const db = await database()
  return result(db.transaction('images').objectStore('images').get('workflow:' + projectId))
}
export async function writeWorkflow(projectId: string, value: WorkflowArchive) {
  const db = await database()
  const transaction = db.transaction('images', 'readwrite')
  const done = commit(transaction)
  transaction.objectStore('images').put(value, 'workflow:' + projectId)
  await done
}
