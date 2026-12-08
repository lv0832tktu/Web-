import { strToU8, zip } from 'fflate'
import { projectSchema, type Project } from './contracts'
import { canRender, hasPublishedContent, renderPage } from './renderer'
import { siteCss } from './site-css'
import { readImage } from './storage'

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function exportWebsite(input: Project) {
  const project = projectSchema.parse(input)
  const urls: Record<string, string> = {}
  const files: Record<string, Uint8Array> = {}
  const active = project.order.map(id => project.sections[id]).filter(section => canRender(section) && hasPublishedContent(section))
  const ids = [...new Set(active.flatMap(section => section.assetId ? [section.assetId] : []))]
  for (const id of ids) {
    const asset = project.assets[id]
    const image = await readImage(id)
    if (!image) throw new Error(`画像「${asset.name}」が見つかりません。再アップロードしてください。`)
    const extension = asset.mime.split('/')[1]
    const path = `assets/${id}.${extension}`
    urls[id] = path
    files[path] = new Uint8Array(await image.arrayBuffer())
  }
  const unlabelled = active.find(section => section.assetId && !section.alt.trim() && !(section.type === 'Video' && section.video))
  if (unlabelled) throw new Error('画像の代替テキストを入力してから書き出してください。')
  files['index.html'] = strToU8(renderPage(project, urls, { externalCss: true }))
  files['styles/site.css'] = strToU8(siteCss)
  files['manifest.json'] = strToU8(JSON.stringify({
    schemaVersion: project.schemaVersion,
    project: { id: project.id, name: project.name, type: project.type, updatedAt: project.updatedAt },
    assets: ids.map(id => ({ ...project.assets[id], path: urls[id] })),
    productFacts: (project.research?.facts ?? []).filter(fact => fact.status !== 'needs-confirmation' && fact.field !== 'image'),
    sources: active.flatMap(section => section.sources.map(url => ({ sectionId: section.id, url }))),
  }, null, 2))
  files['README.txt'] = strToU8(
    'index.html をブラウザで開いて確認し、展開したファイルを同じ階層のまま静的ホスティングに配置してください。\n' +
    '公開前に原稿、リンク、素材の使用許諾、公開先のメタデータを確認してください。画像の出典と権利は manifest.json にあります。\n',
  )
  const archive = await new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 0 }, (error, bytes) => error ? reject(error) : resolve(bytes))
  })
  saveFile(new Blob([Uint8Array.from(archive)], { type: 'application/zip' }), 'lp-auto-studio-site.zip')
}
