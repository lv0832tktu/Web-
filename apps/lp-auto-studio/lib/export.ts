import { zip } from 'fflate'
import { projectSchema, type Project } from './contracts'
import { assetPath, buildSiteFiles, libraryNeeds, publishedAssets, type SiteFiles } from './delivery/site'
import { inspectContent } from './delivery/quality'
import { readImage } from './storage'

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function zipFiles(files: SiteFiles) {
  return new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 3 }, (error, bytes) => error ? reject(error) : resolve(bytes))
  })
}

export async function exportWebsite(input: Project) {
  const project = projectSchema.parse(input)
  const issue = inspectContent(project).find(finding => finding.code === 'alt' || finding.code === 'reference-image')
  if (issue) throw new Error(issue.message)
  const files: SiteFiles = {}
  for (const id of publishedAssets(project)) {
    const asset = project.assets[id]
    const image = await readImage(id)
    if (!image) throw new Error(`画像「${asset.name}」が見つかりません。再アップロードしてください。`)
    files[assetPath(id, asset.mime)] = new Uint8Array(await image.arrayBuffer())
  }
  const runtime = libraryNeeds(project)
  const vendor = [
    ...(runtime.gsap ? ['scripts/gsap.min.js'] : []),
    ...(runtime.three ? ['scripts/three.module.js', 'scripts/three.core.js', 'licenses/three.txt'] : []),
  ]
  for (const path of vendor) {
    const response = await fetch('/api/delivery?runtime=' + path.split('/').at(-1))
    if (!response.ok) throw new Error('演出に必要なライブラリーを取得できません。')
    files[path] = new Uint8Array(await response.arrayBuffer())
  }
  const archive = await zipFiles(buildSiteFiles(project, files))
  saveFile(new Blob([Uint8Array.from(archive)], { type: 'application/zip' }), 'lp-auto-studio-site.zip')
}
