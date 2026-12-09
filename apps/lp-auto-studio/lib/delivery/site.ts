import { strToU8 } from 'fflate'
import type { Project } from '../contracts'
import { sectionsForPage, type SitePage } from '../composition'
import { canRender, escapeHtml, hasPublishedContent, renderPage, type ResponsiveImages } from '../renderer'
import { siteCss } from '../site-css'
import { siteScript, stageScript } from './runtime'

export type SiteFiles = Record<string, Uint8Array>
const candidates = ['index', 'products', 'story'] as const

export function publishedPages(project: Project): SitePage[] {
  if (!project.splitBrandPages || project.type !== 'brand') return ['index']
  return candidates.filter(page => page === 'index' || sectionsForPage(project, page).some(section =>
    section.type !== 'Header' && section.type !== 'Footer' && canRender(section) && hasPublishedContent(section)))
}

export function publishedAssets(project: Project) {
  return [...new Set(publishedPages(project).flatMap(page => sectionsForPage(project, page)
    .filter(section => canRender(section) && hasPublishedContent(section)).flatMap(section => section.assetId ? [section.assetId] : [])))]
}

export const assetPath = (id: string, mime: string) => `assets/${id}.${mime.split('/')[1]}`

export function libraryNeeds(project: Project) {
  const visible = publishedPages(project).flatMap(page => sectionsForPage(project, page)
    .filter(section => canRender(section) && hasPublishedContent(section)))
  return {
    gsap: visible.some(section => section.motion && section.motion !== 'none'),
    three: visible.some(section => section.stage && section.assetId && !['Header', 'Footer', 'Video'].includes(section.type)),
  }
}

export function buildSiteFiles(project: Project, supplied: SiteFiles, canonicalBase?: string, responsive?: ResponsiveImages): SiteFiles {
  const urls = Object.fromEntries(publishedAssets(project).map(id => [id, assetPath(id, project.assets[id].mime)]))
  const files: SiteFiles = { ...supplied }
  const pages = publishedPages(project)
  const runtime = libraryNeeds(project)
  const canonical = (page: string) => canonicalBase ? new URL(page === 'index' ? '' : page + '.html', canonicalBase).href : undefined
  for (const page of pages) {
    files[page + '.html'] = strToU8(renderPage(project, urls, {
      page, externalCss: true, canonical: canonical(page), script: true, responsive,
    }))
  }
  files['styles/site.css'] = strToU8(siteCss)
  files['scripts/site.js'] = strToU8(siteScript)
  if (runtime.three) files['scripts/stage.js'] = strToU8(stageScript)
  if (canonicalBase) {
    files['sitemap.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(page =>
      `<url><loc>${escapeHtml(canonical(page)!)}</loc></url>`).join('')}</urlset>`)
    files['robots.txt'] = strToU8(`User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', canonicalBase).href}\n`)
  } else {
    files['robots.txt.example'] = strToU8('User-agent: *\nAllow: /\n# Sitemap: https://your-domain.example/sitemap.xml\n')
  }
  files['manifest.json'] = strToU8(JSON.stringify({
    schemaVersion: project.schemaVersion,
    project: { id: project.id, name: project.name, type: project.type, updatedAt: project.updatedAt },
    pages: pages.map(page => ({ path: page + '.html', canonical: canonical(page) })),
    assets: Object.keys(urls).map(id => ({ ...project.assets[id], path: urls[id], variants: responsive?.[id] })),
    design: project.design,
    productFacts: (project.research?.facts ?? []).filter(fact => fact.status !== 'needs-confirmation' && fact.field !== 'image'),
    sources: project.order.map(id => project.sections[id]).filter(canRender).flatMap(section =>
      section.sources.map(url => ({ sectionId: section.id, url }))),
    libraries: [
      ...(runtime.gsap ? [{ name: 'GSAP', license: 'https://gsap.com/standard-license/' }] : []),
      ...(runtime.three ? [{ name: 'Three.js', license: 'licenses/three.txt' }] : []),
    ],
  }, null, 2))
  files['README.txt'] = strToU8(
    'HTML・CSS・JavaScript・assets を同じ構成で静的ホスティングに配置してください。演出の確認には HTTP(S) が必要です。\n' +
    '公開前に原稿、リンク、素材の使用権、公開先メタデータを確認してください。素材の出典と利用条件は manifest.json にあります。\n' +
    '印刷・提出用のプレビューや品質レポートが同梱されている場合は、公開先へのアップロード対象から外せます。\n',
  )
  return files
}
