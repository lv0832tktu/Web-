import { researchRequest, publicUrl } from '../../../lib/research/schema'
import { extractPage, styleLinks } from '../../../lib/research/extract'
import { limitedBody } from '../../../lib/request-body'
import { limitedResearch, publicReader } from '../../../lib/research/public-fetch'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  let parsed
  try { parsed = researchRequest.safeParse(JSON.parse(new TextDecoder().decode(await limitedBody(request, 12_000)))) }
  catch (error) { if (error instanceof RangeError) return new Response(null, { status: 413 }) }
  if (!parsed?.success) return Response.json({ error: '公開 URL と商品名を確認してください。' }, { status: 400 })
  const input = parsed.data
  try {
    return await limitedResearch(async () => {
      const errors: string[] = []
      const reader = publicReader()
      const productUrl = input.discoveryUrl || input.productUrl
      let candidates: string[] = []
      if (!productUrl && input.productName && process.env.STUDIO_SEARXNG_URL) {
        try {
          const search = new URL(process.env.STUDIO_SEARXNG_URL)
          if (search.protocol !== 'https:' || search.username || search.password) throw new Error()
          search.searchParams.set('q', input.productName + ' 公式 商品')
          search.searchParams.set('format', 'json')
          const response = await fetch(search, { redirect: 'error', signal: AbortSignal.timeout(5_000) })
          if (!response.ok) throw new Error()
          const body = await response.text()
          if (body.length > 500_000) throw new Error()
          const data = JSON.parse(body)
          candidates = [...new Set<string>((Array.isArray(data.results) ? data.results : []).slice(0, 12)
            .flatMap((result: { url?: unknown }) => publicUrl.safeParse(result.url).success ? [result.url] : []))].slice(0, 5)
        } catch { errors.push('商品名検索を利用できません。公式の商品 URL を入力してください。') }
      } else if (!productUrl && input.productName) {
        errors.push('商品名検索には検索サービスの設定が必要です。商品 URL または手入力で続けられます。')
      }
      const read = async (url: string, forReference: boolean) => {
        try {
          const page = await reader(url)
          const styles: string[] = []
          if (forReference) for (const link of styleLinks(page.text, page.url)) {
            try { styles.push((await reader(link, 'css')).text) } catch { /* Keep HTML analysis. */ }
          }
          return extractPage(page.text, page.url, styles.join('\n'))
        } catch { errors.push(`${new URL(url).hostname} の公開情報を収集できませんでした。手入力で続けられます。`); return null }
      }
      const product = productUrl ? await read(productUrl, false) : null
      const references = await Promise.all(input.references.map(url => read(url, true)))
      return Response.json({ candidates, facts: product?.facts ?? [], references: references.flatMap(entry => entry ? [entry.analysis] : []), errors })
    })
  } catch {
    return Response.json({ error: '調査が混雑しています。少し待って再試行してください。' }, { status: 429 })
  }
}
