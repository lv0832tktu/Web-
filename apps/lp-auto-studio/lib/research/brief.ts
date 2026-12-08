import { factSchema, publicUrl, type Fact } from './schema'

const labels = new Map<string, Fact['field']>([
  ['商品名', 'name'], ['商品説明', 'description'], ['商品概要', 'description'],
  ['成分', 'ingredients'], ['原材料', 'ingredients'], ['含有成分', 'ingredients'],
  ['特徴', 'features'], ['特長', 'features'], ['使い方', 'usage'], ['使用方法', 'usage'],
  ['ブランド説明', 'brand'], ['ブランドストーリー', 'brand'], ['価格', 'price'],
  ['FAQ', 'faq'], ['よくある質問', 'faq'], ['購入先URL', 'purchase'], ['購入URL', 'purchase'],
])
const urlLabels = ['商品URL', '公式URL', '参考URL', '参考サイト', '参考サイトURL']
const keyOf = (value: string) => value.normalize('NFKC').toUpperCase().replace(/\s/g, '')

export function parseProjectBrief(notes: string) {
  const facts: Fact[] = []
  const references = new Set<string>()
  let productUrl = ''
  const now = new Date().toISOString()
  let current: { label: string; chunks: string[] } | null = null
  function finish() {
    if (!current) return
    const { label, chunks } = current
    const value = chunks.join('\n').trim()
    if (urlLabels.includes(label)) {
      const urls = value.split(/\s+/).filter(url => {
        const parsed = publicUrl.safeParse(url)
        if (!parsed.success) return false
        const address = new URL(url)
        return !address.username && !address.password
      })
      if (label.startsWith('参考')) urls.forEach(url => references.add(url))
      else if (!productUrl) productUrl = urls[0] ?? ''
    }
    const field = labels.get(label)
    if (!field) return
    const result = factSchema.safeParse({
      field, value: value.slice(0, 1200), source: null, status: 'needs-confirmation',
      confidence: .75, retrievedAt: now,
    })
    if (result.success && !facts.some(fact => fact.field === field && fact.value === result.data.value)) facts.push(result.data)
  }
  for (const line of notes.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:[-・*]\s*)?([^：:]{1,32})[：:]\s*(.*)$/)
    if (match && !/^\s*https?[:：]/i.test(line)) {
      const label = keyOf(match[1])
      if (labels.has(label) || urlLabels.includes(label)) {
        finish()
        current = { label, chunks: [match[2]] }
        continue
      }
      // A new, unknown brief heading belongs to the creative notes, not a fact.
      if (!/^\s*(Q|A|質問|回答)\s*[：:]/i.test(line)) {
        finish()
        current = null
        continue
      }
    }
    if (current && line.trim()) current.chunks.push(line.trim())
  }
  finish()
  return { facts, productUrl, references: [...references].slice(0, 3) }
}
