import { expect, test } from 'vitest'
import { parseProjectBrief } from '../lib/research/brief'
import { extractPage, styleLinks } from '../lib/research/extract'
import { assertPublicAddress } from '../lib/research/public-fetch'
import { applyCreative, propose } from '../lib/research/creative'
import { emptyResearch } from '../lib/research/schema'
import { newProject } from '../lib/library'

test('collects attributed unverified facts and structural measurements without copying reference text', () => {
  const url = 'https://store.example.org/tea'
  const html = `<link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="https://other.example.org/theme.css">
    <script type="application/ld+json">{"@graph":[{"@type":"Product","name":"山の茶","description":"香ばしい茶葉","image":"/photo.webp","offers":{"price":"1200","priceCurrency":"JPY"},"additionalProperty":{"name":"原材料","value":"茶葉"}}]}</script>
    <style>h1{color:#124533;font-family:serif; padding-block:24px} section{gap:32px}</style>
    <header><nav></nav></header><main><section class="hero"><h1>コピーしてはいけない見出し</h1><img width="800" height="400"><button>購入する</button></section><section id="faq"><h2>FAQ</h2><details></details></section></main>`
  const { facts, analysis } = extractPage(html, url)
  expect(facts.map(fact => fact.value)).toEqual(['山の茶', '香ばしい茶葉', '1200 JPY', '原材料 — 茶葉', 'https://store.example.org/photo.webp'])
  expect(facts.every(fact => fact.status === 'needs-confirmation' && fact.source === url)).toBe(true)
  expect(analysis.blocks).toContain('section / hero')
  expect(analysis.blocks).toContain('section / faq')
  expect(analysis.palette).toEqual(['#124533'])
  expect(analysis.typography).toContain('font-family: serif')
  expect(analysis.spacing).toContain('padding-block: 24px')
  expect(analysis.media.landscape).toBe(1)
  expect(analysis.ctas).toBe(1)
  expect(JSON.stringify(analysis)).not.toContain('コピーしてはいけない')
  expect(styleLinks(html, url)).toEqual(['https://store.example.org/base.css'])
})

test('rejects private, loopback, link-local, metadata, mapped and reserved destinations', () => {
  for (const ip of ['0.0.0.0', '127.0.0.1', '10.2.3.4', '169.254.169.254', '100.100.100.200', '172.16.2.3',
    '192.168.0.1', '224.1.2.3', '::1', '::', '::ffff:127.0.0.1', 'fc00::2', 'fe80::1', '2001:db8::1']) {
    expect(() => assertPublicAddress(ip)).toThrow()
  }
  expect(() => assertPublicAddress('1.1.1.1')).not.toThrow()
  expect(() => assertPublicAddress('2606:4700:4700::1111')).not.toThrow()
})

test('product context produces distinct creative structure and requires approval to apply it', () => {
  const nursery = propose({ ...emptyResearch, productName: '庭のハーブティー' }, 'brand')
  const hardware = propose({ ...emptyResearch, productName: '精密計測メーター' }, 'brand')
  expect(nursery.direction).toBe('botanical')
  expect(hardware.direction).toBe('precision')
  expect(nursery.outline).not.toEqual(hardware.outline)
  const project = newProject('ハーブティー', 'brand')
  expect(applyCreative(project, nursery)).toBe(project)
  const published = applyCreative(project, { ...nursery, approvedAt: new Date().toISOString() })
  expect(published.order).toEqual(expect.arrayContaining(project.order))
  expect(published.order.map(id => published.sections[id].type)).toContain('IngredientFeature')
  const customOutline = { ...nursery, outline: ['Header', 'Hero', 'CTA'], approvedAt: new Date().toISOString() }
  const withExistingFooter = applyCreative(project, customOutline)
  expect(withExistingFooter.order.at(-1)).toBe(project.order.at(-1))
  const withClosingAction = applyCreative(project, { ...customOutline, outline: [...customOutline.outline, 'Footer'] })
  expect(withClosingAction.order.slice(-3).map(id => withClosingAction.sections[id].type)).toEqual(['BrandStory', 'CTA', 'Footer'])
})


test('extracts labeled brief facts as approval candidates without treating directions as product claims', () => {
  const parsed = parseProjectBrief('商品名：朝露茶\n商品URL：https://example.org/tea\n参考サイト：https://example.net/lp\n原材料：茶葉\n使い方：カップに茶葉を入れる\nお湯を注ぐ\nデザイン：余白多め、明朝。')
  expect(parsed.productUrl).toBe('https://example.org/tea')
  expect(parsed.references).toEqual(['https://example.net/lp'])
  expect(parsed.facts.map(fact => [fact.field, fact.value, fact.status])).toEqual([
    ['name', '朝露茶', 'needs-confirmation'], ['ingredients', '茶葉', 'needs-confirmation'],
    ['usage', 'カップに茶葉を入れる\nお湯を注ぐ', 'needs-confirmation'],
  ])
})
