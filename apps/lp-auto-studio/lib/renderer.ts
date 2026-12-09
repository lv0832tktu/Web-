import { link, type Project, type Section } from './contracts'
import { pageLabels, sectionsForPage, type SitePage } from './composition'
import { library, needsVerification } from './library'
import { editingCss, siteCss } from './site-css'

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

export function canRender(section: Section) {
  return !section.hidden && (!needsVerification(section.type) || (section.verified && section.sources.length > 0))
}

export function hasPublishedContent(section: Section) {
  const navigation = section.type === 'Header' || section.type === 'Footer'
  return Boolean(
    section.heading.trim() || section.assetId || (section.cta.trim() && safeLink(section.href)) ||
    (!navigation && (section.eyebrow.trim() || section.body.trim() || (section.type === 'Video' && section.video))) ||
    (library[section.type].items && section.items.some(item => navigation
      ? item.title.trim() && safeLink(item.text)
      : item.title.trim() || item.text.trim())),
  )
}

function safeLink(value: string) {
  const parsed = link.safeParse(value)
  return parsed.success ? escapeHtml(parsed.data) : ''
}

function navigation(section: Section) {
  const links = section.items.map(item => {
    const href = safeLink(item.text)
    return item.title && href ? `<a href="${href}">${escapeHtml(item.title)}</a>` : ''
  })
  const href = safeLink(section.href)
  const duplicate = section.items.some(item => safeLink(item.text) === href ||
    /^(?:index|products|story)\.html$/.test(item.text) && href.startsWith(item.text + '#'))
  if (section.cta && href && !duplicate) links.push(`<a href="${href}">${escapeHtml(section.cta)}</a>`)
  return links.some(Boolean) ? `<nav aria-label="${library[section.type].label}">${links.join('')}</nav>` : ''
}

function entries(section: Section) {
  const items = section.items.filter(item => item.title || item.text)
  if (!items.length) return ''
  if (section.type === 'FAQ') {
    return `<div class="faq">${items.map(item => `<details><summary>${escapeHtml(item.title)}</summary><p>${escapeHtml(item.text)}</p></details>`).join('')}</div>`
  }
  if (section.type === 'Comparison') {
    return `<table class="comparison" aria-label="${escapeHtml(section.heading || '比較')}"><tbody>${items.map(item => `<tr><th scope="row">${escapeHtml(item.title)}</th><td>${escapeHtml(item.text)}</td></tr>`).join('')}</tbody></table>`
  }
  if (section.type === 'ProductDetails' || section.type === 'IngredientGrid') {
    return `<dl class="entries">${items.map(item => `<div><dt>${escapeHtml(item.title)}</dt><dd>${escapeHtml(item.text)}</dd></div>`).join('')}</dl>`
  }
  const tag = section.type === 'HowToUse' ? 'ol' : 'ul'
  return `<${tag} class="entries">${items.map(item => `<li>${item.title ? `<h3>${escapeHtml(item.title)}</h3>` : ''}${item.text ? `<p>${escapeHtml(item.text)}</p>` : ''}</li>`).join('')}</${tag}>`
}

export type ResponsiveImages = Record<string, { path: string; width: number }[]>

function imageSizes(section: Section) {
  const art = section.art
  if (art?.align === 'full' || art?.layout === 'frame') return '(max-width: 1456px) 88vw, 1280px'
  if (art?.layout === 'column') return '(max-width: 950px) 88vw, 832px'
  if (art?.layout === 'spread' || art?.layout === 'inset' || art?.layout === 'rail' && section.type === 'Hero') {
    return '(max-width: 700px) 88vw, (max-width: 1456px) 49vw, 700px'
  }
  if (art?.layout === 'rail') return '(max-width: 740px) 88vw, 650px'
  return section.variant === 'split' || section.variant === 'reverse'
    ? '(max-width: 640px) 88vw, (max-width: 1456px) 41vw, 600px'
    : section.variant === 'feature' ? '(max-width: 1364px) 88vw, 1200px' : '(max-width: 820px) 88vw, 720px'
}

function media(section: Section, project: Project, urls: Record<string, string>, responsive?: ResponsiveImages, stage = false) {
  const asset = section.assetId ? project.assets[section.assetId] : null
  const url = asset ? urls[asset.id] : ''
  if (section.type === 'Video' && /^https:\/\//i.test(section.video)) {
    return `<figure class="media"><video controls playsinline preload="none" aria-label="${escapeHtml(section.heading || '動画')}" src="${escapeHtml(section.video)}"${url ? ` poster="${escapeHtml(url)}"` : ''}></video></figure>`
  }
  if (!asset || !url) return ''
  const loading = section.type === 'Hero' ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'
  const variants = responsive?.[asset.id]
  const srcset = variants?.length ? ` srcset="${variants.map(item => `${escapeHtml(item.path)} ${item.width}w`).join(', ')}" sizes="${imageSizes(section)}"` : ''
  const orientation = asset.width / asset.height < .88 ? 'portrait' : asset.width / asset.height > 1.18 ? 'landscape' : 'square'
  return `<figure class="media"><img data-orientation="${orientation}"${srcset} src="${escapeHtml(url)}" alt="${escapeHtml(section.alt)}" width="${asset.width}" height="${asset.height}" ${loading} style="object-fit:${section.fit};object-position:${section.focalX}% ${section.focalY}%">${stage ? '<button type="button" class="stage-toggle" data-stage>画像を3Dで見る</button>' : ''}</figure>`
}

function renderBlock(section: Section, project: Project, urls: Record<string, string>, headingTag: 'h1' | 'h2', editing: boolean, landmark: boolean, responsive?: ResponsiveImages) {
  const marker = editing ? ' data-section' : ''
  const edit = (field: string) => editing ? ` data-edit="${field}"` : ''
  const declarations = [
    section.headlineScale && `--head-scale:${section.headlineScale / 100}`,
    section.bodySize && `--body-size:${section.bodySize}px`,
    section.customBackground && `background-color:${section.customBackground};--inset-bg:${section.customBackground}`,
    section.customText && `color:${section.customText}`,
  ].filter(Boolean)
  const identity = `id="${section.id}" data-block="${section.type}"${marker}${declarations.length ? ` style="${declarations.join(';')}"` : ''}`
  const art = section.art
  const styleAttributes = art ? ` data-layout="${art.layout}" data-align="${art.align}" data-image-style="${art.imageTreatment}"` : ''
  const writing = art?.writing === 'vertical' && section.heading.length <= 32 ? ' data-vertical' : ''
  const visual = media(section, project, urls, responsive, !!section.stage && !editing && !['Header', 'Footer', 'Video'].includes(section.type))
  if (section.type === 'Header' || section.type === 'Footer') {
    const tag = landmark ? section.type.toLowerCase() : 'div'
    return `<${tag} ${identity} class="site-nav tone-${section.tone}"><div class="wordmark"${edit('heading')}>${escapeHtml(section.heading)}</div>${visual}${navigation(section)}</${tag}>`
  }
  const href = safeLink(section.href)
  const layout = visual ? section.variant : 'center'
  const heading = section.heading ? escapeHtml(section.heading) : editing ? library[section.type].label : ''
  const sources = section.sources.filter(url => /^https:\/\//i.test(url))
  return `<section ${identity} ${styleAttributes} data-motion="${editing ? 'none' : section.motion ?? 'none'}" class="block ${section.type.toLowerCase()} ${layout} tone-${section.tone} space-${section.spacing}"><div class="inner"><div class="copy">
    ${section.eyebrow ? `<p class="eyebrow"${edit('eyebrow')}>${escapeHtml(section.eyebrow)}</p>` : ''}
    ${heading ? `<${headingTag}${writing}${edit('heading')}${!section.heading ? ' data-placeholder' : ''}>${heading}</${headingTag}>` : ''}
    ${section.body ? `<p${edit('body')}>${escapeHtml(section.body)}</p>` : ''}
    ${section.cta && href ? `<a class="cta-link" href="${href}">${escapeHtml(section.cta)}</a>` : ''}
    </div>${visual}</div>${entries(section)}
    ${sources.length ? `<ul class="sources">${sources.map((url, index) => `<li><a href="${escapeHtml(url)}">出典 ${index + 1}</a></li>`).join('')}</ul>` : ''}
    </section>`
}

export function renderPage(project: Project, urls: Record<string, string>, options: { editing?: boolean; externalCss?: boolean; page?: SitePage; canonical?: string; script?: boolean; responsive?: ResponsiveImages } = {}) {
  const { theme } = project
  const font = theme.typography === 'serif' ? 'Georgia,"Yu Mincho","Hiragino Mincho ProN",serif' : 'system-ui,sans-serif'
  const tokens = `:root{--c-bg:${theme.background};--c-surface:${theme.surface};--c-text:${theme.text};--c-primary:${theme.primary};--c-accent:${theme.accent};--c-on-primary:${theme.onPrimary};--c-on-accent:${theme.onAccent ?? theme.onPrimary};--font-head:${font}}`
  const page = options.page ?? 'index'
  const visible = sectionsForPage(project, page).filter(section => canRender(section) && (options.editing || hasPublishedContent(section)))
  const firstHeading = visible.find(section => section.type === 'Hero' && section.heading)
    ?? visible.find(section => section.type !== 'Header' && section.type !== 'Footer' && section.heading)
  const header = visible[0]?.type === 'Header' ? visible.shift() : undefined
  const footer = visible.at(-1)?.type === 'Footer' ? visible.pop() : undefined
  const block = (section: Section, landmark = false) => renderBlock(
    section, project, urls, firstHeading?.id === section.id ? 'h1' : 'h2', !!options.editing, landmark, options.responsive,
  )
  const missingHeading = !firstHeading && !options.editing ? `<h1 class="page-title">${escapeHtml(page === 'index' ? project.name : pageLabels[page])}</h1>` : ''
  const blocks = `${header ? block(header, true) : ''}<main id="main-content">${missingHeading}${visible.map(section => block(section)).join('')}</main>${footer ? block(footer, true) : ''}`
  const style = options.externalCss ? '<link rel="stylesheet" href="styles/site.css">' : `<style>${siteCss}${options.editing ? editingCss : ''}</style>`
  const title = escapeHtml(page === 'index' ? project.name : `${pageLabels[page]} | ${project.name}`)
  const description = escapeHtml(page === 'index' || !project.description ? project.description : `${pageLabels[page]}。 ${project.description}`)
  const canonical = options.canonical ? `<link rel="canonical" href="${escapeHtml(options.canonical)}">` : ''
  const script = options.script ? '<script type="module" src="scripts/site.js"></script>' : ''
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title><meta name="description" content="${description}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:type" content="website">
    <style>${tokens}</style>${style}${canonical}${script}</head><body${project.design ? ` data-direction="${project.design.style.layout}" data-rhythm="${project.design.style.rhythm}" data-type-pair="${project.design.style.typography}"` : ''}><a class="skip-link" href="#main-content">本文へ移動</a>${blocks}</body></html>`
}
